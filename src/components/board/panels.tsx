"use client";

import { useTransition } from "react";
import { resolveSwap } from "@/actions/swap";
import Link from "next/link";
import { canAssign, conflictShiftIds, dateOf, dayName, describeConflict, formatDate, formatRange, weekStartOf, type Conflict, type RulesInput } from "@/lib/rules";
import type { BoardData } from "@/server/data";
import type { BoardApi } from "./use-board";

export function ConflictsPanel({
  conflicts,
  input,
  hitId,
  setHitId,
}: {
  conflicts: Conflict[];
  input: RulesInput;
  hitId: string | null;
  setHitId: (id: string | null) => void;
}) {
  return (
    <section className="panel" aria-label="Conflicts">
      <h2 className="panel-title">
        <span>Checks</span>
        <span className={`mono normal-case tracking-normal ${conflicts.length ? "text-bad" : "text-ok"}`} data-testid="conflict-count">
          {conflicts.length === 0 ? "all clear" : `${conflicts.length} to fix`}
        </span>
      </h2>
      {conflicts.length === 0 ? (
        <p className="p-3 text-[13px] text-ink-2">
          No double bookings, everyone gets {input.restHours} hours of rest, nobody is over their weekly limit and every shift is filled.
        </p>
      ) : (
        <ul className="grid gap-1.5 p-2" data-testid="conflicts">
          {conflicts.map((c) => {
            const text = describeConflict(c, input);
            return (
              <li key={c.id}>
                <button
                  type="button"
                  className="conflict"
                  data-kind={c.kind}
                  aria-pressed={hitId === c.id}
                  onClick={() => setHitId(hitId === c.id ? null : c.id)}
                  onMouseEnter={() => setHitId(c.id)}
                  onMouseLeave={() => setHitId(null)}
                  title="Show on the board"
                >
                  <b>{text.title}</b>
                  <span>{text.detail}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export const hitShiftIds = (conflicts: Conflict[], hitId: string | null) => new Set(conflicts.filter((c) => c.id === hitId).flatMap(conflictShiftIds));

export function SwapsPanel({ data, input, api }: { data: BoardData; input: RulesInput; api: BoardApi }) {
  const [pending, start] = useTransition();
  if (data.swaps.length === 0) return null;
  const name = (id: string) => data.staff.find((s) => s.id === id)?.name ?? "Someone";

  return (
    <section className="panel" aria-label="Swap requests">
      <h2 className="panel-title">
        <span>Swap requests</span>
        <span className="mono normal-case tracking-normal">{data.swaps.length}</span>
      </h2>
      <ul className="grid gap-2 p-2">
        {data.swaps.map((swap) => {
          const week = weekStartOf(dateOf(swap.startsAt));
          const here = week === data.weekStart;
          // The rules can only be previewed for the week on screen. The server checks again either way.
          const verdict = here ? canAssign(input, swap.toStaffId, swap.shiftId) : null;
          const answer = (decision: "approved" | "declined") =>
            start(async () => {
              const result = await resolveSwap({ biz: data.business.slug, swapId: swap.id, decision });
              if (result.ok) {
                api.toast(decision === "approved" ? `Approved. ${name(swap.toStaffId)} now has the shift.` : "Declined. Nothing changed.");
                api.announceChange();
              } else api.toast(result.error, { tone: "error" });
            });
          return (
            <li key={swap.id} className="grid gap-1.5 rounded-md bg-surface-2 p-2 text-[13px]">
              <p>
                <b>{name(swap.fromStaffId)}</b> asks <b>{name(swap.toStaffId)}</b> to take{" "}
                {dayName(swap.startsAt)} {formatDate(swap.startsAt)} {swap.label.toLowerCase()} <span className="mono text-ink-2">{formatRange(swap)}</span>.
              </p>
              {!here && (
                <Link className="text-xs font-semibold underline underline-offset-2" href={`/b/${data.business.slug}/week/${week}`}>
                  Open that week
                </Link>
              )}
              {verdict && !verdict.ok && <p className="text-xs font-semibold text-bad">Cannot approve: {verdict.message}</p>}
              <div className="flex gap-2">
                <button type="button" className="btn btn-ink flex-1" disabled={pending || (verdict !== null && !verdict.ok)} onClick={() => answer("approved")}>
                  Approve
                </button>
                <button type="button" className="btn flex-1" disabled={pending} onClick={() => answer("declined")}>
                  Decline
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
