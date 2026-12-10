import {
  applyOps,
  canAssign,
  dateOf,
  dayName,
  formatClock,
  formatRange,
  introducedConflicts,
  weekDays,
  weekStartOf,
  type Conflict,
  type Op,
  type RulesInput,
} from "@/lib/rules";
import type { BoardData, BoardShift, BoardStaff } from "@/server/data";

export type ViewAssignment = { id?: string; shiftId: string; staffId: string };
export type View = { shifts: BoardShift[]; assignments: ViewAssignment[] };

/** A reversible change. Undo sends `back`, redo sends `forward`. */
export type Command = { label: string; forward: Op[]; back: Op[] };

export const key = (a: { shiftId: string; staffId: string }) => `${a.shiftId}:${a.staffId}`;

export function toInput(data: BoardData, view: View): RulesInput {
  return {
    staff: data.staff.map(({ id, name, role, maxHours }) => ({ id, name, role, maxHours })),
    shifts: view.shifts.map(({ id, label, role, required, startsAt, endsAt }) => ({ id, label, role, required, startsAt, endsAt })),
    assignments: view.assignments.map(({ shiftId, staffId }) => ({ shiftId, staffId })),
    restHours: data.business.restHours,
    weekStart: data.weekStart,
  };
}

/** The optimistic reducer: the same `applyOps` the server runs. An invalid batch leaves the view alone. */
export function reduceView(data: BoardData, view: View, ops: Op[]): View {
  const result = applyOps(toInput(data, view), ops);
  if (!result.ok) return view;
  const ids = new Map(view.assignments.map((a) => [key(a), a.id]));
  const times = new Map(result.state.shifts.map((s) => [s.id, s]));
  return {
    shifts: view.shifts.map((s) => {
      const next = times.get(s.id);
      return next && (next.startsAt !== s.startsAt || next.endsAt !== s.endsAt) ? { ...s, startsAt: next.startsAt, endsAt: next.endsAt } : s;
    }),
    assignments: result.state.assignments.map((a) => ({ ...a, id: ids.get(key(a)) })),
  };
}

export type Row = { label: string; usual: string; cells: BoardShift[][] };

/** Rows are shift names (Morning, Evening, Night); columns are the seven days. */
export function buildRows(shifts: BoardShift[], weekStart: string): { days: string[]; rows: Row[]; weekShifts: BoardShift[] } {
  const days = weekDays(weekStart);
  const weekShifts = shifts.filter((s) => weekStartOf(dateOf(s.startsAt)) === weekStart);
  const order = new Map<string, number>();
  for (const s of weekShifts) {
    const rank = s.sort * 10000 + Number(s.startsAt.slice(11, 13)) * 60 + Number(s.startsAt.slice(14));
    order.set(s.label, Math.min(order.get(s.label) ?? Infinity, rank));
  }
  const rows = [...order.entries()]
    .sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]))
    .map(([label]) => {
      const mine = weekShifts.filter((s) => s.label === label);
      const counts = new Map<string, number>();
      for (const s of mine) counts.set(formatRange(s), (counts.get(formatRange(s)) ?? 0) + 1);
      const usual = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
      return { label, usual, cells: days.map((day) => mine.filter((s) => dateOf(s.startsAt) === day)) };
    });
  return { days, rows, weekShifts };
}

export const shiftName = (s: BoardShift) => `${dayName(s.startsAt)} ${s.label.toLowerCase()}`;

export type DropState = { state: "ok" | "warn" | "no" | "self"; message: string; added: Conflict[] };

/** What would happen if this person were dropped on this shift. Drives the glow, the grey-out and the hint. */
export function dropState(input: RulesInput, staffId: string, shift: BoardShift, fromShiftId: string | null): DropState {
  if (fromShiftId === shift.id) return { state: "self", message: "Already here.", added: [] };
  const verdict = canAssign(input, staffId, shift.id, { leavingShiftId: fromShiftId ?? undefined });
  if (!verdict.ok) return { state: "no", message: verdict.message, added: [] };
  const ops: Op[] = [
    ...(fromShiftId ? [{ type: "unassign" as const, shiftId: fromShiftId, staffId }] : []),
    { type: "assign" as const, shiftId: shift.id, staffId },
  ];
  const after = applyOps(input, ops);
  if (!after.ok) return { state: "no", message: after.message, added: [] };
  const added = introducedConflicts(input, after.state).filter((c) => c.kind !== "unfilled");
  return { state: added.length ? "warn" : "ok", message: "", added };
}

export function assignCommand(person: BoardStaff, shift: BoardShift, from: BoardShift | null): Command {
  if (from) {
    return {
      label: `Moved ${person.name} to ${shiftName(shift)}`,
      forward: [
        { type: "unassign", shiftId: from.id, staffId: person.id },
        { type: "assign", shiftId: shift.id, staffId: person.id },
      ],
      back: [
        { type: "unassign", shiftId: shift.id, staffId: person.id },
        { type: "assign", shiftId: from.id, staffId: person.id },
      ],
    };
  }
  return {
    label: `Assigned ${person.name} to ${shiftName(shift)}`,
    forward: [{ type: "assign", shiftId: shift.id, staffId: person.id }],
    back: [{ type: "unassign", shiftId: shift.id, staffId: person.id }],
  };
}

export function unassignCommand(person: BoardStaff, shift: BoardShift): Command {
  return {
    label: `Took ${person.name} off ${shiftName(shift)}`,
    forward: [{ type: "unassign", shiftId: shift.id, staffId: person.id }],
    back: [{ type: "assign", shiftId: shift.id, staffId: person.id }],
  };
}

export function resizeCommand(shift: BoardShift, startsAt: string, endsAt: string): Command {
  const times = (a: string, b: string, c: string, d: string): Op => ({ type: "setTimes", shiftId: shift.id, startsAt: a, endsAt: b, expectStartsAt: c, expectEndsAt: d });
  return {
    label: `${shiftName(shift)[0]!.toUpperCase()}${shiftName(shift).slice(1)} is now ${formatClock(startsAt)}–${formatClock(endsAt)}`,
    forward: [times(startsAt, endsAt, shift.startsAt, shift.endsAt)],
    back: [times(shift.startsAt, shift.endsAt, startsAt, endsAt)],
  };
}
