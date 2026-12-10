"use server";

import { and, eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { ownerOf } from "@/auth";
import { BAD_INPUT, fail, SIGNED_OUT, type ActionResult } from "@/lib/result";
import { ClockTime, dateOf, evaluate, LocalDate, ShiftSchema, shiftTimes, weekStartOf } from "@/lib/rules";
import { getBusiness, loadRulesInput, markEdited, toLocal, toPg } from "@/server/data";
import { db, schema } from "@/server/db";

const { shifts } = schema;

const Fields = z.object({
  biz: z.string().min(1).max(64),
  label: z.string().trim().min(1, "Give the shift a name").max(40),
  role: z.string().trim().max(40).transform((r) => (r === "" ? null : r)).nullable(),
  required: z.coerce.number().int().min(1, "At least one person").max(12, "At most 12 people"),
  start: ClockTime,
  end: ClockTime,
});
const SaveInput = Fields.extend({ shiftId: z.string().uuid() });
const CreateInput = Fields.extend({ day: LocalDate });
const DeleteInput = z.object({ biz: z.string().min(1).max(64), shiftId: z.string().uuid() });

const firstIssue = (error: z.ZodError) => error.issues[0]?.message ?? BAD_INPUT;

export async function saveShift(raw: z.input<typeof SaveInput>): Promise<ActionResult> {
  const parsed = SaveInput.safeParse(raw);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const { biz, shiftId, label, role, required, start, end } = parsed.data;
  if (!(await ownerOf(biz))) return fail(SIGNED_OUT);
  const business = await getBusiness(biz);
  if (!business) return fail("This business no longer exists.");

  const result = await db().transaction(async (tx): Promise<ActionResult> => {
    const [row] = await tx.select().from(shifts).where(and(eq(shifts.id, shiftId), eq(shifts.businessId, business.id))).limit(1);
    if (!row) return fail("This shift no longer exists.");
    const day = dateOf(toLocal(row.startsAt));
    const weekStart = weekStartOf(day);
    const next = ShiftSchema.safeParse({ id: row.id, label, role, required, ...shiftTimes(day, start, end) });
    if (!next.success) return fail(firstIssue(next.error));

    const { input } = await loadRulesInput(tx, business, weekStart);
    const after = { ...input, shifts: input.shifts.map((s) => (s.id === row.id ? next.data : s)) };
    const clash = evaluate(after).find((c) => c.kind === "overlap" && c.shiftIds.includes(row.id));
    if (clash && clash.kind === "overlap") {
      const name = input.staff.find((s) => s.id === clash.staffId)?.name ?? "Someone";
      return fail(`${name} would be on two shifts at once with these times.`);
    }
    if (next.data.role) {
      const onShift = new Set(input.assignments.filter((a) => a.shiftId === row.id).map((a) => a.staffId));
      const wrong = input.staff.find((s) => onShift.has(s.id) && s.role !== next.data.role);
      if (wrong) return fail(`${wrong.name} is a ${wrong.role}. Take them off the shift before limiting it to ${next.data.role}.`);
    }
    await tx
      .update(shifts)
      .set({ label, role, required, startsAt: toPg(next.data.startsAt), endsAt: toPg(next.data.endsAt) })
      .where(eq(shifts.id, row.id));
    await markEdited(tx, business.id, weekStart);
    return { ok: true };
  });
  refresh();
  return result;
}

export async function createShift(raw: z.input<typeof CreateInput>): Promise<ActionResult<{ shiftId: string }>> {
  const parsed = CreateInput.safeParse(raw);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const { biz, day, label, role, required, start, end } = parsed.data;
  if (!(await ownerOf(biz))) return fail(SIGNED_OUT);
  const business = await getBusiness(biz);
  if (!business) return fail("This business no longer exists.");
  const id = crypto.randomUUID();
  const next = ShiftSchema.safeParse({ id, label, role, required, ...shiftTimes(day, start, end) });
  if (!next.success) return fail(firstIssue(next.error));
  await db().transaction(async (tx) => {
    await tx.insert(shifts).values({
      id,
      businessId: business.id,
      label,
      role,
      required,
      // Keeps rows in time order when labels are new: minutes from midnight.
      sort: Number(start.slice(0, 2)) * 60 + Number(start.slice(3)),
      startsAt: toPg(next.data.startsAt),
      endsAt: toPg(next.data.endsAt),
    });
    await markEdited(tx, business.id, weekStartOf(day));
  });
  refresh();
  return { ok: true, shiftId: id };
}

export async function deleteShift(raw: z.input<typeof DeleteInput>): Promise<ActionResult> {
  const parsed = DeleteInput.safeParse(raw);
  if (!parsed.success) return fail(BAD_INPUT);
  const { biz, shiftId } = parsed.data;
  if (!(await ownerOf(biz))) return fail(SIGNED_OUT);
  const business = await getBusiness(biz);
  if (!business) return fail("This business no longer exists.");
  const result = await db().transaction(async (tx): Promise<ActionResult> => {
    const [row] = await tx.delete(shifts).where(and(eq(shifts.id, shiftId), eq(shifts.businessId, business.id))).returning({ startsAt: shifts.startsAt });
    if (!row) return fail("This shift was already deleted.");
    await markEdited(tx, business.id, weekStartOf(dateOf(toLocal(row.startsAt))));
    return { ok: true };
  });
  refresh();
  return result;
}
