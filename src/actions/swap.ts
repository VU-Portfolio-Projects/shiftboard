"use server";

import { and, eq, sql } from "drizzle-orm";
import { refresh, revalidateTag } from "next/cache";
import { z } from "zod";
import { ownerOf } from "@/auth";
import { todayLocal } from "@/lib/dates";
import { BAD_INPUT, fail, scheduleTag, SIGNED_OUT, type ActionResult } from "@/lib/result";
import { canAssign, dateOf, weekStartOf } from "@/lib/rules";
import { buildSnapshot, getBusiness, loadRulesInput, markEdited, toLocal } from "@/server/data";
import { db, schema, transact } from "@/server/db";

const { assignments, shifts, staff, swaps, weeks } = schema;

const RequestInput = z.object({
  token: z.string().min(8).max(64),
  assignmentId: z.string().uuid(),
  toStaffId: z.string().uuid(),
});

/** Public: called from a staff link. The link token is the only credential. */
export async function requestSwap(raw: z.input<typeof RequestInput>): Promise<ActionResult> {
  const parsed = RequestInput.safeParse(raw);
  if (!parsed.success) return fail(BAD_INPUT);
  const { token, assignmentId, toStaffId } = parsed.data;
  const d = db();
  const [me] = await d.select().from(staff).where(eq(staff.linkToken, token)).limit(1);
  if (!me || me.removedAt) return fail("This link is no longer active.");
  const [mine] = await d
    .select({ id: assignments.id, startsAt: shifts.startsAt })
    .from(assignments)
    .innerJoin(shifts, eq(shifts.id, assignments.shiftId))
    .where(and(eq(assignments.id, assignmentId), eq(assignments.staffId, me.id)))
    .limit(1);
  if (!mine) return fail("That shift is no longer yours. Refresh to see your current shifts.");
  if (dateOf(toLocal(mine.startsAt)) < todayLocal()) return fail("That shift has already happened.");
  const [other] = await d.select().from(staff).where(and(eq(staff.id, toStaffId), eq(staff.businessId, me.businessId))).limit(1);
  if (!other || other.removedAt || other.id === me.id) return fail("Pick a colleague to swap with.");
  const open = await d.select({ id: swaps.id }).from(swaps).where(and(eq(swaps.fromAssignment, assignmentId), eq(swaps.status, "asked"))).limit(1);
  if (open.length) return fail("You already asked to swap this shift. The owner has not answered yet.");

  await d.insert(swaps).values({ businessId: me.businessId, fromAssignment: assignmentId, toStaff: toStaffId });
  revalidateTag(scheduleTag(me.businessId), { expire: 0 });
  return { ok: true };
}

const ResolveInput = z.object({
  biz: z.string().min(1).max(64),
  swapId: z.string().uuid(),
  decision: z.enum(["approved", "declined"]),
});

export async function resolveSwap(raw: z.input<typeof ResolveInput>): Promise<ActionResult> {
  const parsed = ResolveInput.safeParse(raw);
  if (!parsed.success) return fail(BAD_INPUT);
  const { biz, swapId, decision } = parsed.data;
  if (!(await ownerOf(biz))) return fail(SIGNED_OUT);
  const business = await getBusiness(biz);
  if (!business) return fail("This business no longer exists.");

  const result = await transact(async (tx): Promise<ActionResult> => {
    await tx.execute(sql`select id from businesses where id = ${business.id} for update`);
    const [swap] = await tx.select().from(swaps).where(and(eq(swaps.id, swapId), eq(swaps.businessId, business.id))).limit(1);
    if (!swap || swap.status !== "asked") return fail("This request was already answered.");
    if (decision === "approved") {
      const [from] = await tx
        .select({ id: assignments.id, shiftId: assignments.shiftId, startsAt: shifts.startsAt })
        .from(assignments)
        .innerJoin(shifts, eq(shifts.id, assignments.shiftId))
        .where(eq(assignments.id, swap.fromAssignment))
        .limit(1);
      if (!from) return fail("That shift assignment no longer exists.");
      const weekStart = weekStartOf(dateOf(toLocal(from.startsAt)));
      const { input } = await loadRulesInput(tx, business, weekStart);
      const verdict = canAssign(input, swap.toStaff, from.shiftId);
      if (!verdict.ok) return fail(`Cannot approve: ${verdict.message}`);
      // Changing the person on the same row keeps the swap's link to it.
      await tx.update(assignments).set({ staffId: swap.toStaff, createdBy: "swap" }).where(eq(assignments.id, from.id));
      const [week] = await tx.select().from(weeks).where(and(eq(weeks.businessId, business.id), eq(weeks.startDate, weekStart))).limit(1);
      if (week?.status === "published") {
        // Nothing else is pending on this week, so the approved swap goes straight to staff links.
        await tx.update(weeks).set({ snapshot: await buildSnapshot(tx, business.id, weekStart), publishedAt: new Date() }).where(and(eq(weeks.businessId, business.id), eq(weeks.startDate, weekStart)));
      } else {
        await markEdited(tx, business.id, weekStart);
      }
    }
    await tx.update(swaps).set({ status: decision, resolvedAt: new Date() }).where(eq(swaps.id, swap.id));
    return { ok: true };
  });
  if (result.ok) revalidateTag(scheduleTag(business.id), { expire: 0 });
  refresh();
  return result;
}
