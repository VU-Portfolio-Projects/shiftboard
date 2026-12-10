"use server";

import { and, asc, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { refresh, revalidateTag } from "next/cache";
import { z } from "zod";
import { ownerOf } from "@/auth";
import { BAD_INPUT, fail, scheduleTag, SIGNED_OUT, type ActionResult } from "@/lib/result";
import { addDays, describeConflict, evaluate, fromMinutes, LocalDate, shiftTimes, toMinutes, weekStartOf } from "@/lib/rules";
import { buildSnapshot, getBusiness, loadRulesInput, toLocal, toPg } from "@/server/data";
import { db, schema } from "@/server/db";

const { assignments, shifts, shiftTemplates, staff, weeks } = schema;

const WeekInput = z.object({
  biz: z.string().min(1).max(64),
  weekStart: LocalDate.refine((d) => weekStartOf(d) === d, "A week starts on a Monday"),
});

const PublishInput = WeekInput.extend({
  /** True once the owner has seen the conflict list and chosen to publish anyway. */
  confirmed: z.boolean(),
});

export type PublishResult =
  | { ok: true; publishedAt: string }
  | { ok: false; error: string; conflicts?: { title: string; detail: string }[] };

export async function publishWeek(raw: z.input<typeof PublishInput>): Promise<PublishResult> {
  const parsed = PublishInput.safeParse(raw);
  if (!parsed.success) return fail(BAD_INPUT);
  const { biz, weekStart, confirmed } = parsed.data;
  if (!(await ownerOf(biz))) return fail(SIGNED_OUT);
  const business = await getBusiness(biz);
  if (!business) return fail("This business no longer exists.");

  const result = await db().transaction(async (tx): Promise<PublishResult> => {
    await tx.execute(sql`select id from businesses where id = ${business.id} for update`);
    const { input } = await loadRulesInput(tx, business, weekStart);
    const conflicts = evaluate(input);
    if (conflicts.length > 0 && !confirmed) {
      // The server's own list, in case the board on screen was out of date.
      return { ok: false, error: "This week has conflicts. Confirm to publish anyway.", conflicts: conflicts.map((c) => describeConflict(c, input)) };
    }
    const snapshot = await buildSnapshot(tx, business.id, weekStart);
    if (snapshot.shifts.length === 0) return fail("There are no shifts in this week to publish.");
    const publishedAt = new Date();
    await tx
      .insert(weeks)
      .values({ businessId: business.id, startDate: weekStart, status: "published", publishedAt, snapshot })
      .onConflictDoUpdate({ target: [weeks.businessId, weeks.startDate], set: { status: "published", publishedAt, snapshot } });
    return { ok: true, publishedAt: publishedAt.toISOString() };
  });

  if (result.ok) {
    // Staff links are cached under this tag. Expire now so the next open shows the new week.
    revalidateTag(scheduleTag(business.id), { expire: 0 });
  }
  refresh();
  return result;
}

async function weekIsEmpty(businessId: string, weekStart: string) {
  const rows = await db()
    .select({ id: shifts.id })
    .from(shifts)
    .where(and(eq(shifts.businessId, businessId), gte(shifts.startsAt, toPg(`${weekStart}T00:00`)), lt(shifts.startsAt, toPg(`${addDays(weekStart, 7)}T00:00`))))
    .limit(1);
  return rows.length === 0;
}

export async function copyLastWeek(raw: z.input<typeof WeekInput>): Promise<ActionResult<{ shifts: number; assignments: number; left: number }>> {
  const parsed = WeekInput.safeParse(raw);
  if (!parsed.success) return fail(BAD_INPUT);
  const { biz, weekStart } = parsed.data;
  if (!(await ownerOf(biz))) return fail(SIGNED_OUT);
  const business = await getBusiness(biz);
  if (!business) return fail("This business no longer exists.");
  if (!(await weekIsEmpty(business.id, weekStart))) return fail("This week already has shifts. Copy only works on an empty week.");

  const previous = addDays(weekStart, -7);
  const source = await db()
    .select()
    .from(shifts)
    .where(and(eq(shifts.businessId, business.id), gte(shifts.startsAt, toPg(`${previous}T00:00`)), lt(shifts.startsAt, toPg(`${weekStart}T00:00`))))
    .orderBy(asc(shifts.startsAt), asc(shifts.sort));
  if (source.length === 0) return fail("Last week has no shifts to copy.");
  const sourceAssignments = await db()
    .select()
    .from(assignments)
    .where(inArray(assignments.shiftId, source.map((s) => s.id)))
    .orderBy(asc(assignments.createdAt), asc(assignments.id));
  const active = new Set(
    (await db().select({ id: staff.id, removedAt: staff.removedAt }).from(staff).where(eq(staff.businessId, business.id)))
      .filter((s) => !s.removedAt)
      .map((s) => s.id),
  );

  const plusWeek = (pg: string) => toPg(fromMinutes(toMinutes(toLocal(pg)) + 7 * 1440));
  const idMap = new Map(source.map((s) => [s.id, crypto.randomUUID()]));
  // People who have left are not copied: their slots come across as Open.
  const kept = sourceAssignments.filter((a) => active.has(a.staffId));
  await db().transaction(async (tx) => {
    await tx.insert(shifts).values(
      source.map((s) => ({ id: idMap.get(s.id)!, businessId: business.id, label: s.label, role: s.role, required: s.required, sort: s.sort, startsAt: plusWeek(s.startsAt), endsAt: plusWeek(s.endsAt) })),
    );
    if (kept.length) {
      await tx.insert(assignments).values(
        kept.map((a, i) => ({ shiftId: idMap.get(a.shiftId)!, staffId: a.staffId, createdBy: "copy", createdAt: new Date(Date.now() + i) })),
      );
    }
    await tx.insert(weeks).values({ businessId: business.id, startDate: weekStart, status: "draft" }).onConflictDoNothing();
  });
  refresh();
  return { ok: true, shifts: source.length, assignments: kept.length, left: sourceAssignments.length - kept.length };
}

export async function startFromTemplates(raw: z.input<typeof WeekInput>): Promise<ActionResult<{ shifts: number }>> {
  const parsed = WeekInput.safeParse(raw);
  if (!parsed.success) return fail(BAD_INPUT);
  const { biz, weekStart } = parsed.data;
  if (!(await ownerOf(biz))) return fail(SIGNED_OUT);
  const business = await getBusiness(biz);
  if (!business) return fail("This business no longer exists.");
  if (!(await weekIsEmpty(business.id, weekStart))) return fail("This week already has shifts.");
  const templates = await db().select().from(shiftTemplates).where(eq(shiftTemplates.businessId, business.id));
  if (templates.length === 0) return fail("There are no shift templates yet.");
  await db().transaction(async (tx) => {
    await tx.insert(shifts).values(
      templates.map((t) => {
        const times = shiftTimes(addDays(weekStart, t.weekday), t.startTime, t.endTime);
        return { businessId: business.id, label: t.label, role: t.role, required: t.required, sort: t.sort, startsAt: toPg(times.startsAt), endsAt: toPg(times.endsAt) };
      }),
    );
    await tx.insert(weeks).values({ businessId: business.id, startDate: weekStart, status: "draft" }).onConflictDoNothing();
  });
  refresh();
  return { ok: true, shifts: templates.length };
}
