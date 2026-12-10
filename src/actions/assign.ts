"use server";

import { and, eq, sql } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { ownerOf } from "@/auth";
import { BAD_INPUT, fail, SIGNED_OUT, type ActionResult } from "@/lib/result";
import { applyOps, dateOf, LocalDate, OpSchema, weekStartOf } from "@/lib/rules";
import { getBusiness, loadRulesInput, markEdited, toPg } from "@/server/data";
import { db, schema } from "@/server/db";

const Input = z.object({
  biz: z.string().min(1).max(64),
  weekStart: LocalDate,
  ops: z.array(OpSchema).min(1).max(20),
});

/**
 * Every drag, resize, palette command, undo and redo ends up here as a small batch of ops.
 * The batch is checked with the same `applyOps` the board used for its optimistic update,
 * but against fresh rows inside a transaction, then written all-or-nothing.
 */
export async function applyBoardOps(raw: z.input<typeof Input>): Promise<ActionResult> {
  const parsed = Input.safeParse(raw);
  if (!parsed.success) return fail(BAD_INPUT);
  const { biz, weekStart, ops } = parsed.data;
  if (!(await ownerOf(biz))) return fail(SIGNED_OUT);
  const business = await getBusiness(biz);
  if (!business) return fail("This business no longer exists.");

  const result = await db().transaction(async (tx): Promise<ActionResult> => {
    // One writer at a time per business, so two tabs cannot interleave half a move.
    await tx.execute(sql`select id from businesses where id = ${business.id} for update`);
    const { input, staffRows } = await loadRulesInput(tx, business, weekStart);
    const active = new Set(staffRows.filter((s) => !s.removedAt).map((s) => s.id));
    if (ops.some((op) => op.type === "assign" && !active.has(op.staffId))) {
      return fail("That person is no longer on the staff list.");
    }
    const editable = new Set(input.shifts.filter((s) => weekStartOf(dateOf(s.startsAt)) === weekStart).map((s) => s.id));
    if (ops.some((op) => !editable.has(op.shiftId))) {
      return fail("That shift is no longer in this week. The board has been refreshed.");
    }
    const checked = applyOps(input, ops);
    if (!checked.ok) return fail(checked.message);

    for (const op of ops) {
      if (op.type === "assign") {
        await tx.insert(schema.assignments).values({ shiftId: op.shiftId, staffId: op.staffId, createdBy: "owner" });
      } else if (op.type === "unassign") {
        await tx
          .delete(schema.assignments)
          .where(and(eq(schema.assignments.shiftId, op.shiftId), eq(schema.assignments.staffId, op.staffId)));
      } else {
        await tx
          .update(schema.shifts)
          .set({ startsAt: toPg(op.startsAt), endsAt: toPg(op.endsAt) })
          .where(eq(schema.shifts.id, op.shiftId));
      }
    }
    await markEdited(tx, business.id, weekStart);
    return { ok: true };
  });

  // Re-render the board from the database either way: on failure this is what
  // replaces the optimistic state with the truth.
  refresh();
  return result;
}
