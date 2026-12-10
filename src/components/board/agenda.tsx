"use client";

import Link from "next/link";
import { useState } from "react";
import { Dialog } from "@/components/dialog";
import { coverageForDay, crossesMidnight, dayName, dayShort, describeConflict, formatClock, formatDate, formatRange, type Conflict, type RulesInput } from "@/lib/rules";
import type { BoardData, BoardShift, BoardStaff } from "@/server/data";
import { resized } from "./cells";
import { assignCommand, dropState, resizeCommand, unassignCommand } from "./model";
import type { BoardApi } from "./use-board";

const LEVEL_TEXT = { ok: "covered", warn: "rule broken", short: "short", none: "no shifts" } as const;

/**
 * Below 700px a seven-column grid is unreadable and drag targets are too small, so the board
 * becomes one day at a time. Tapping a shift opens a bottom sheet where each person is a
 * switch, with the same live rule checks the desktop drag shows.
 */
export function Agenda({
  data,
  api,
  days,
  weekShifts,
  input,
  conflicts,
  today,
  minutes,
}: {
  data: BoardData;
  api: BoardApi;
  days: string[];
  weekShifts: BoardShift[];
  input: RulesInput;
  conflicts: Conflict[];
  today: string;
  minutes: Map<string, number>;
}) {
  const [day, setDay] = useState(days.includes(today) ? today : days[0]!);
  const [openId, setOpenId] = useState<string | null>(null);
  const shifts = weekShifts.filter((s) => s.startsAt.startsWith(day));
  const open = weekShifts.find((s) => s.id === openId) ?? null;
  const staffById = new Map(data.staff.map((s) => [s.id, s]));
  const onShift = (shift: BoardShift) => input.assignments.filter((a) => a.shiftId === shift.id).flatMap((a) => staffById.get(a.staffId) ?? []);
  const badOn = (shift: BoardShift) => new Set(conflicts.flatMap((c) => (c.kind !== "unfilled" && c.shiftIds.includes(shift.id) ? [c.staffId] : [])));
  const dayConflicts = conflicts.filter((c) => (c.kind === "unfilled" ? shifts.some((s) => s.id === c.shiftId) : c.kind !== "hours" && c.shiftIds.some((id) => shifts.some((s) => s.id === id))));

  return (
    <div className="only-agenda grid gap-3">
      <div role="tablist" aria-label="Day" className="grid grid-cols-7 gap-1">
        {days.map((d) => {
          const cover = coverageForDay(input, conflicts, d);
          return (
            <button
              key={d}
              type="button"
              role="tab"
              aria-selected={d === day}
              aria-label={`${dayName(d)} ${formatDate(d)}, ${LEVEL_TEXT[cover.level]}`}
              className={`grid gap-1 rounded-md border px-0.5 pb-1.5 pt-1 text-center ${d === day ? "border-line-strong bg-surface" : "border-transparent"} ${d === today ? "!bg-mark !text-mark-ink" : ""}`}
              onClick={() => setDay(d)}
            >
              <span className="text-[11px] font-semibold">{dayShort(d)}</span>
              <span className="mono text-[13px] font-bold">{Number(d.slice(8))}</span>
              <span className="cover mx-1" data-level={cover.level} />
            </button>
          );
        })}
      </div>

      <div role="tabpanel" aria-label={`${dayName(day)} ${formatDate(day)}`} className="grid gap-2">
        {shifts.length === 0 && <p className="panel p-4 text-[13px] text-ink-2">No shifts on {dayName(day)}. Add one from a wider screen, or copy last week.</p>}
        {shifts.map((shift) => {
          const people = onShift(shift);
          const bad = badOn(shift);
          const missing = Math.max(0, shift.required - people.length);
          return (
            <button key={shift.id} type="button" className="panel grid gap-2 p-3 text-left" onClick={() => setOpenId(shift.id)} aria-label={`${shift.label}, ${formatRange(shift)}, ${people.length} of ${shift.required} filled. Edit.`}>
              <span className="flex items-baseline justify-between gap-2">
                <b className="text-[15px]">{shift.label}</b>
                <span className="mono text-[13px] text-ink-2">
                  {formatRange(shift)}
                  {crossesMidnight(shift) ? " +1" : ""}
                </span>
              </span>
              <span className="flex flex-wrap gap-1.5">
                {people.map((p) => (
                  <span key={p.id} className="chip chip-static !pr-2" data-bad={bad.has(p.id)} data-former={p.removed}>
                    {p.name}
                  </span>
                ))}
                {Array.from({ length: missing }, (_, i) => (
                  <span key={i} className="slot-open">
                    Open
                  </span>
                ))}
              </span>
            </button>
          );
        })}
        {dayConflicts.length > 0 && (
          <ul className="grid gap-1.5">
            {dayConflicts.map((c) => {
              const text = describeConflict(c, input);
              return (
                <li key={c.id} className="conflict" data-kind={c.kind}>
                  <b>{text.title}</b>
                  <span>{text.detail}</span>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <Dialog open={open !== null} onClose={() => setOpenId(null)} className="sheet" labelledBy="sheet-title">
        {open && (
          <Sheet
            shift={open}
            data={data}
            api={api}
            input={input}
            people={onShift(open)}
            minutes={minutes}
            onClose={() => setOpenId(null)}
          />
        )}
      </Dialog>
    </div>
  );
}

function Sheet({
  shift,
  data,
  api,
  input,
  people,
  minutes,
  onClose,
}: {
  shift: BoardShift;
  data: BoardData;
  api: BoardApi;
  input: RulesInput;
  people: BoardStaff[];
  minutes: Map<string, number>;
  onClose: () => void;
}) {
  const on = new Set(people.map((p) => p.id));
  const step = (edge: "start" | "end", steps: number) => {
    const next = resized(shift, edge, steps);
    if (next) api.run(resizeCommand(shift, next.startsAt, next.endsAt));
  };
  const stepper = (edge: "start" | "end", label: string) => (
    <div className="grid gap-1">
      <span className="text-xs font-semibold text-ink-2">{label}</span>
      <div className="flex items-center gap-1">
        <button type="button" className="btn btn-icon !h-11 !w-11 text-lg" disabled={!resized(shift, edge, -1)} onClick={() => step(edge, -1)} aria-label={`${label} 30 minutes earlier`}>
          −
        </button>
        <span className="mono w-16 text-center text-[15px] font-bold" aria-live="polite">
          {formatClock(edge === "start" ? shift.startsAt : shift.endsAt)}
        </span>
        <button type="button" className="btn btn-icon !h-11 !w-11 text-lg" disabled={!resized(shift, edge, 1)} onClick={() => step(edge, 1)} aria-label={`${label} 30 minutes later`}>
          +
        </button>
      </div>
    </div>
  );

  return (
    <div className="grid gap-3 p-4 pb-[max(16px,env(safe-area-inset-bottom))]">
      <div className="mx-auto h-1 w-10 rounded-full bg-line" aria-hidden="true" />
      <div className="flex items-start justify-between gap-3">
        <h2 id="sheet-title" className="text-lg font-bold leading-tight">
          {dayName(shift.startsAt)} {shift.label.toLowerCase()}
          <span className="mono block text-[13px] font-medium text-ink-2">
            {formatDate(shift.startsAt)} · {formatRange(shift)} · {people.length}/{shift.required} filled
          </span>
        </h2>
        <button type="button" className="btn" onClick={onClose}>
          Done
        </button>
      </div>
      <div className="flex flex-wrap gap-x-6 gap-y-2">
        {stepper("start", "Starts")}
        {stepper("end", "Ends")}
      </div>
      <ul className="grid gap-1" aria-label="Who works this shift">
        {data.staff
          .filter((s) => !s.removed || on.has(s.id))
          .map((person) => {
            const isOn = on.has(person.id);
            const drop = isOn ? null : dropState(input, person.id, shift, null);
            const blocked = drop?.state === "no";
            const note = isOn
              ? "On this shift"
              : blocked
                ? drop.message
                : drop?.state === "warn"
                  ? describeConflict(drop.added[0]!, { ...input, assignments: [...input.assignments, { shiftId: shift.id, staffId: person.id }] }).detail
                  : `${person.role} · ${(minutes.get(person.id) ?? 0) / 60}/${person.maxHours} h`;
            return (
              <li key={person.id}>
                <button
                  type="button"
                  role="switch"
                  aria-checked={isOn}
                  disabled={blocked || person.removed}
                  className={`flex min-h-[52px] w-full items-center gap-3 rounded-lg border px-3 py-2 text-left ${isOn ? "border-line-strong bg-mark-soft" : "border-line bg-surface"} disabled:opacity-50`}
                  onClick={() => api.run(isOn ? unassignCommand(person, shift) : assignCommand(person, shift, null))}
                >
                  <span className={`grid h-6 w-6 flex-none place-items-center rounded border-2 text-sm font-bold ${isOn ? "border-mark-ink bg-mark text-mark-ink" : "border-line"}`} aria-hidden="true">
                    {isOn ? "✓" : ""}
                  </span>
                  <span className="grid flex-1">
                    <b className="text-[15px]">{person.name}</b>
                    <span className={`text-xs ${blocked ? "text-bad" : drop?.state === "warn" ? "text-warn" : "text-ink-2"}`}>{note}</span>
                  </span>
                </button>
              </li>
            );
          })}
      </ul>
      <Link href={`/b/${data.business.slug}/week/${data.weekStart}/shift/${shift.id}`} className="btn" scroll={false} onClick={onClose}>
        Headcount, role and more
      </Link>
    </div>
  );
}
