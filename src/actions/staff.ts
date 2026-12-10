"use server";

import { and, eq, gt, inArray, max } from "drizzle-orm";
import { randomBytes } from "node:crypto";
import { refresh, revalidateTag } from "next/cache";
import { z } from "zod";
import { ownerOf } from "@/auth";
import { todayLocal } from "@/lib/dates";
import { BAD_INPUT, fail, scheduleTag, SIGNED_OUT, type ActionResult } from "@/lib/result";
import { dateOf, weekStartOf } from "@/lib/rules";
import { getBusiness, markEdited, toLocal, toPg } from "@/server/data";
import { db, schema, transact } from "@/server/db";

const { assignments, shifts, staff } = schema;

const AddInput = z.object({
  biz: z.string().min(1).max(64),
  name: z.string().trim().min(1, "Enter a name").max(60),
  role: z.string().trim().min(1, "Enter a role").max(40),
  maxHours: z.coerce.number().int().min(1, "At least 1 hour").max(100, "At most 100 hours"),
});
const RemoveInput = z.object({ biz: z.string().min(1).max(64), staffId: z.string().uuid() });

export async function addStaff(raw: z.input<typeof AddInput>): Promise<ActionResult<{ staffId: string }>> {
  const parsed = AddInput.safeParse(raw);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? BAD_INPUT);
  const { biz, name, role, maxHours } = parsed.data;
  if (!(await ownerOf(biz))) return fail(SIGNED_OUT);
  const business = await getBusiness(biz);
  if (!business) return fail("This business no longer exists.");
  const existing = await db().select({ name: staff.name, removedAt: staff.removedAt }).from(staff).where(eq(staff.businessId, business.id));
  const active = existing.filter((s) => !s.removedAt);
  if (active.length >= 40) return fail("The demo is limited to 40 staff.");
  if (active.some((s) => s.name.toLowerCase() === name.toLowerCase())) return fail(`There is already someone called ${name}. Add a surname or initial.`);
  const [top] = await db().select({ value: max(staff.sort) }).from(staff).where(eq(staff.businessId, business.id));
  const [row] = await db()
    .insert(staff)
    .values({ businessId: business.id, name, role, maxHours, sort: (top?.value ?? 0) + 1, linkToken: randomBytes(16).toString("base64url") })
    .returning({ id: staff.id });
  refresh();
  return { ok: true, staffId: row!.id };
}

/**
 * Removing someone keeps their past shifts as history and takes them off every shift that
 * has not started yet. Those slots show as Open on the board.
 */
export async function removeStaff(raw: z.input<typeof RemoveInput>): Promise<ActionResult<{ opened: number }>> {
  const parsed = RemoveInput.safeParse(raw);
  if (!parsed.success) return fail(BAD_INPUT);
  const { biz, staffId } = parsed.data;
  if (!(await ownerOf(biz))) return fail(SIGNED_OUT);
  const business = await getBusiness(biz);
  if (!business) return fail("This business no longer exists.");

  const result = await transact(async (tx): Promise<ActionResult<{ opened: number }>> => {
    const [person] = await tx.select().from(staff).where(and(eq(staff.id, staffId), eq(staff.businessId, business.id))).limit(1);
    if (!person || person.removedAt) return fail("That person was already removed.");
    const future = await tx
      .select({ id: assignments.id, startsAt: shifts.startsAt })
      .from(assignments)
      .innerJoin(shifts, eq(shifts.id, assignments.shiftId))
      .where(and(eq(assignments.staffId, staffId), gt(shifts.startsAt, toPg(`${todayLocal()}T00:00`))));
    if (future.length) {
      await tx.delete(assignments).where(inArray(assignments.id, future.map((f) => f.id)));
      for (const week of new Set(future.map((f) => weekStartOf(dateOf(toLocal(f.startsAt)))))) {
        await markEdited(tx, business.id, week);
      }
    }
    await tx.update(staff).set({ removedAt: new Date() }).where(eq(staff.id, staffId));
    return { ok: true, opened: future.length };
  });
  if (result.ok) revalidateTag(scheduleTag(business.id), { expire: 0 });
  refresh();
  return result;
}
