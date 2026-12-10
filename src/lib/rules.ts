/**
 * The roster rules. One pure module, imported by the client board (live checks while
 * dragging) and by the Server Actions (the same checks before anything is written), so
 * the two can never drift apart.
 *
 * Times are business-local wall-clock strings, "YYYY-MM-DDTHH:mm". A shop runs in one
 * timezone, so no offsets are stored. An overnight shift simply ends on the next date.
 */
import { z } from "zod";

// ---------------------------------------------------------------------------
// Time helpers
// ---------------------------------------------------------------------------

const LOCAL_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export const MAX_SHIFT_MINUTES = 16 * 60;
export const MIN_SHIFT_MINUTES = 30;
export const STEP_MINUTES = 30;

export const LocalDateTime = z
  .string()
  .regex(LOCAL_RE, "Use YYYY-MM-DDTHH:mm")
  .refine((s) => !Number.isNaN(Date.parse(`${s}:00Z`)), "Not a real date");
export const LocalDate = z
  .string()
  .regex(DATE_RE, "Use YYYY-MM-DD")
  .refine((s) => !Number.isNaN(Date.parse(`${s}T00:00:00Z`)), "Not a real date");
export const ClockTime = z.string().regex(TIME_RE, "Use HH:mm");

/** Minutes since the epoch for a local wall-clock string (parsed as if UTC, so no DST surprises). */
export function toMinutes(local: string): number {
  return Math.floor(Date.parse(`${local.length === 10 ? `${local}T00:00` : local}:00Z`) / 60000);
}

export function fromMinutes(minutes: number): string {
  return new Date(minutes * 60000).toISOString().slice(0, 16);
}

export function dateOf(local: string): string {
  return local.slice(0, 10);
}

export function addDays(date: string, days: number): string {
  return fromMinutes(toMinutes(date) + days * 1440).slice(0, 10);
}

/** 0 = Monday … 6 = Sunday. */
export function weekdayIndex(date: string): number {
  return (new Date(`${dateOf(date)}T00:00:00Z`).getUTCDay() + 6) % 7;
}

/** The Monday on or before the given date. */
export function weekStartOf(date: string): string {
  return addDays(dateOf(date), -weekdayIndex(date));
}

export function weekDays(weekStart: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
}

/** Builds start and end for a shift on a day. An end at or before the start means the next day. */
export function shiftTimes(day: string, start: string, end: string): { startsAt: string; endsAt: string } {
  const startsAt = `${day}T${start}`;
  const endDay = end <= start ? addDays(day, 1) : day;
  return { startsAt, endsAt: `${endDay}T${end}` };
}

type Timed = { startsAt: string; endsAt: string };

export function durationMinutes(s: Timed): number {
  return toMinutes(s.endsAt) - toMinutes(s.startsAt);
}

/** True when part of the shift is worked on the day after it starts. */
export function crossesMidnight(s: Timed): boolean {
  return toMinutes(s.endsAt) > toMinutes(addDays(dateOf(s.startsAt), 1));
}

export const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;
export const DAY_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

export function dayName(date: string): string {
  return DAY_NAMES[weekdayIndex(date)]!;
}
export function dayShort(date: string): string {
  return DAY_SHORT[weekdayIndex(date)]!;
}
/** "14 Dec" */
export function formatDate(date: string): string {
  const d = new Date(`${dateOf(date)}T00:00:00Z`);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

/** "7am", "3:30pm" */
export function formatClock(local: string): string {
  const [h, m] = local.slice(-5).split(":").map(Number) as [number, number];
  const suffix = h < 12 ? "am" : "pm";
  const hour = h % 12 === 0 ? 12 : h % 12;
  return m === 0 ? `${hour}${suffix}` : `${hour}:${String(m).padStart(2, "0")}${suffix}`;
}

/** "7am–3pm" */
export function formatRange(s: Timed): string {
  return `${formatClock(s.startsAt)}–${formatClock(s.endsAt)}`;
}

export function formatHours(minutes: number): string {
  const h = minutes / 60;
  const text = Number.isInteger(h) ? String(h) : h.toFixed(1);
  return `${text} ${h === 1 ? "hour" : "hours"}`;
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

const Id = z.string().min(1).max(64);

export const StaffSchema = z.object({
  id: Id,
  name: z.string().min(1).max(60),
  role: z.string().min(1).max(40),
  maxHours: z.number().int().min(1).max(100),
});
export type Staff = z.infer<typeof StaffSchema>;

export const ShiftSchema = z
  .object({
    id: Id,
    label: z.string().min(1).max(40),
    /** null means anyone can work it. */
    role: z.string().min(1).max(40).nullable(),
    required: z.number().int().min(1).max(12),
    startsAt: LocalDateTime,
    endsAt: LocalDateTime,
  })
  .refine((s) => durationMinutes(s) >= MIN_SHIFT_MINUTES, {
    message: "A shift must end after it starts",
    path: ["endsAt"],
  })
  .refine((s) => durationMinutes(s) <= MAX_SHIFT_MINUTES, {
    message: "A shift can be at most 16 hours",
    path: ["endsAt"],
  });
export type Shift = z.infer<typeof ShiftSchema>;

export const AssignmentSchema = z.object({ shiftId: Id, staffId: Id });
export type Assignment = z.infer<typeof AssignmentSchema>;

export const RulesInputSchema = z.object({
  staff: z.array(StaffSchema),
  /** May include shifts just outside the week: they count for overlap and rest only. */
  shifts: z.array(ShiftSchema),
  assignments: z.array(AssignmentSchema),
  restHours: z.number().int().min(0).max(24),
  weekStart: LocalDate,
});
export type RulesInput = z.infer<typeof RulesInputSchema>;

export const OpSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("assign"), shiftId: Id, staffId: Id }),
  z.object({ type: z.literal("unassign"), shiftId: Id, staffId: Id }),
  z.object({
    type: z.literal("setTimes"),
    shiftId: Id,
    startsAt: LocalDateTime,
    endsAt: LocalDateTime,
    /** What the caller believed the times were. A mismatch means someone else changed them. */
    expectStartsAt: LocalDateTime,
    expectEndsAt: LocalDateTime,
  }),
]);
export type Op = z.infer<typeof OpSchema>;

export type Conflict =
  | { kind: "overlap"; id: string; staffId: string; shiftIds: [string, string]; minutes: number }
  | { kind: "rest"; id: string; staffId: string; shiftIds: [string, string]; gapMinutes: number; restHours: number }
  | { kind: "hours"; id: string; staffId: string; shiftIds: string[]; hours: number; maxHours: number }
  | { kind: "unfilled"; id: string; shiftId: string; missing: number; required: number };

export type BlockReason = "duplicate" | "overlap" | "role" | "missing" | "stale" | "times";
export type Verdict = { ok: true } | { ok: false; reason: BlockReason; message: string };

// ---------------------------------------------------------------------------
// Evaluation
// ---------------------------------------------------------------------------

function inWeek(s: Timed, weekStart: string): boolean {
  const start = toMinutes(s.startsAt);
  const w = toMinutes(weekStart);
  return start >= w && start < w + 7 * 1440;
}

function byStart(a: Shift, b: Shift): number {
  return toMinutes(a.startsAt) - toMinutes(b.startsAt) || a.id.localeCompare(b.id);
}

/** Every rule problem in the week, in a stable order: people first (by first shift), then open shifts. */
export function evaluate(input: RulesInput): Conflict[] {
  const shiftById = new Map(input.shifts.map((s) => [s.id, s]));
  const staffIds = new Set(input.staff.map((s) => s.id));
  const perStaff = new Map<string, Shift[]>();
  const filled = new Map<string, number>();

  for (const a of input.assignments) {
    const s = shiftById.get(a.shiftId);
    if (!s || !staffIds.has(a.staffId)) continue;
    filled.set(s.id, (filled.get(s.id) ?? 0) + 1);
    const list = perStaff.get(a.staffId);
    if (list) list.push(s);
    else perStaff.set(a.staffId, [s]);
  }

  const out: Conflict[] = [];
  const restMinutes = input.restHours * 60;

  for (const person of input.staff) {
    const mine = (perStaff.get(person.id) ?? []).slice().sort(byStart);
    for (let i = 0; i < mine.length; i++) {
      for (let j = i + 1; j < mine.length; j++) {
        const a = mine[i]!;
        const b = mine[j]!;
        // A pair is only reported when at least one of the two is in the week on screen.
        if (!inWeek(a, input.weekStart) && !inWeek(b, input.weekStart)) continue;
        const gap = toMinutes(b.startsAt) - toMinutes(a.endsAt);
        if (gap < 0) {
          const minutes = Math.min(toMinutes(a.endsAt), toMinutes(b.endsAt)) - toMinutes(b.startsAt);
          out.push({ kind: "overlap", id: `overlap:${person.id}:${a.id}:${b.id}`, staffId: person.id, shiftIds: [a.id, b.id], minutes });
        } else if (gap > 0 && gap < restMinutes) {
          // gap === 0 is a double shift: one continuous stretch, caught by weekly hours instead.
          out.push({ kind: "rest", id: `rest:${person.id}:${a.id}:${b.id}`, staffId: person.id, shiftIds: [a.id, b.id], gapMinutes: gap, restHours: input.restHours });
        }
      }
    }
    const weekShifts = mine.filter((s) => inWeek(s, input.weekStart));
    const minutes = weekShifts.reduce((sum, s) => sum + durationMinutes(s), 0);
    if (minutes > person.maxHours * 60) {
      out.push({ kind: "hours", id: `hours:${person.id}`, staffId: person.id, shiftIds: weekShifts.map((s) => s.id), hours: minutes / 60, maxHours: person.maxHours });
    }
  }

  for (const s of input.shifts.filter((x) => inWeek(x, input.weekStart)).sort(byStart)) {
    const have = filled.get(s.id) ?? 0;
    if (have < s.required) {
      out.push({ kind: "unfilled", id: `unfilled:${s.id}`, shiftId: s.id, missing: s.required - have, required: s.required });
    }
  }
  return out;
}

/** Hours each person works in the week on screen. */
export function weeklyMinutes(input: RulesInput): Map<string, number> {
  const shiftById = new Map(input.shifts.map((s) => [s.id, s]));
  const out = new Map<string, number>();
  for (const a of input.assignments) {
    const s = shiftById.get(a.shiftId);
    if (!s || !inWeek(s, input.weekStart)) continue;
    out.set(a.staffId, (out.get(a.staffId) ?? 0) + durationMinutes(s));
  }
  return out;
}

/**
 * Hard rules: things that cannot be saved at all. Rest gap and weekly hours are not here on
 * purpose. An owner may knowingly break those, so they are warnings from `evaluate`.
 */
export function canAssign(
  input: RulesInput,
  staffId: string,
  shiftId: string,
  opts: { leavingShiftId?: string } = {},
): Verdict {
  const person = input.staff.find((s) => s.id === staffId);
  const target = input.shifts.find((s) => s.id === shiftId);
  if (!person) return { ok: false, reason: "missing", message: "That person is no longer on the staff list." };
  if (!target) return { ok: false, reason: "missing", message: "That shift no longer exists." };

  const shiftById = new Map(input.shifts.map((s) => [s.id, s]));
  const mine = input.assignments.filter((a) => a.staffId === staffId && a.shiftId !== opts.leavingShiftId);
  if (mine.some((a) => a.shiftId === shiftId)) {
    return { ok: false, reason: "duplicate", message: `${person.name} is already on this shift.` };
  }
  if (target.role && target.role !== person.role) {
    return { ok: false, reason: "role", message: `This shift needs a ${target.role}. ${person.name} is a ${person.role}.` };
  }
  for (const a of mine) {
    const other = shiftById.get(a.shiftId);
    if (!other) continue;
    if (toMinutes(other.startsAt) < toMinutes(target.endsAt) && toMinutes(target.startsAt) < toMinutes(other.endsAt)) {
      return {
        ok: false,
        reason: "overlap",
        message: `${person.name} already works ${dayName(other.startsAt)} ${formatRange(other)}, which overlaps.`,
      };
    }
  }
  return { ok: true };
}

export type OpsResult =
  | { ok: true; state: RulesInput }
  | { ok: false; reason: BlockReason; message: string; opIndex: number };

/**
 * Applies a batch of changes to a copy of the state. The client uses it for the optimistic
 * board, the server uses it on fresh database rows before writing. All or nothing.
 */
export function applyOps(input: RulesInput, ops: readonly Op[]): OpsResult {
  let state: RulesInput = { ...input, shifts: input.shifts.slice(), assignments: input.assignments.slice() };
  const fail = (opIndex: number, reason: BlockReason, message: string): OpsResult => ({ ok: false, reason, message, opIndex });

  for (const [index, op] of ops.entries()) {
    if (op.type === "assign") {
      const verdict = canAssign(state, op.staffId, op.shiftId);
      if (!verdict.ok) return fail(index, verdict.reason, verdict.message);
      state = { ...state, assignments: [...state.assignments, { shiftId: op.shiftId, staffId: op.staffId }] };
    } else if (op.type === "unassign") {
      const at = state.assignments.findIndex((a) => a.shiftId === op.shiftId && a.staffId === op.staffId);
      if (at === -1) return fail(index, "stale", "This shift was changed somewhere else. The board has been refreshed.");
      state = { ...state, assignments: state.assignments.filter((_, i) => i !== at) };
    } else {
      const current = state.shifts.find((s) => s.id === op.shiftId);
      if (!current) return fail(index, "missing", "That shift no longer exists.");
      if (current.startsAt !== op.expectStartsAt || current.endsAt !== op.expectEndsAt) {
        return fail(index, "stale", "This shift's times were changed somewhere else. The board has been refreshed.");
      }
      const next = ShiftSchema.safeParse({ ...current, startsAt: op.startsAt, endsAt: op.endsAt });
      if (!next.success) return fail(index, "times", next.error.issues[0]?.message ?? "Those times are not valid.");
      if (dateOf(next.data.startsAt) !== dateOf(current.startsAt)) {
        return fail(index, "times", "A shift has to start on its own day.");
      }
      state = { ...state, shifts: state.shifts.map((s) => (s.id === op.shiftId ? next.data : s)) };
      const clash = evaluate(state).find((c) => c.kind === "overlap" && c.shiftIds.includes(op.shiftId));
      if (clash && clash.kind === "overlap") {
        const name = state.staff.find((s) => s.id === clash.staffId)?.name ?? "Someone";
        return fail(index, "overlap", `${name} would be on two shifts at once.`);
      }
    }
  }
  return { ok: true, state };
}

/** Conflicts present after a change that were not there before. */
export function introducedConflicts(before: RulesInput, after: RulesInput): Conflict[] {
  const had = new Set(evaluate(before).map((c) => c.id));
  return evaluate(after).filter((c) => !had.has(c.id));
}

/** Shift ids touched by a conflict, for highlighting chips and cells. */
export function conflictShiftIds(c: Conflict): string[] {
  return c.kind === "unfilled" ? [c.shiftId] : c.shiftIds;
}

export type CoverageLevel = "ok" | "warn" | "short" | "none";
export type Coverage = { filled: number; required: number; level: CoverageLevel };

/** The coverage strip for one day: short if any shift is under headcount, warn if a rule is broken. */
export function coverageForDay(input: RulesInput, conflicts: readonly Conflict[], day: string): Coverage {
  const shifts = input.shifts.filter((s) => dateOf(s.startsAt) === day && inWeek(s, input.weekStart));
  if (shifts.length === 0) return { filled: 0, required: 0, level: "none" };
  const staffIds = new Set(input.staff.map((s) => s.id));
  const ids = new Set(shifts.map((s) => s.id));
  let filled = 0;
  let required = 0;
  let short = false;
  for (const s of shifts) {
    const have = input.assignments.filter((a) => a.shiftId === s.id && staffIds.has(a.staffId)).length;
    filled += Math.min(have, s.required);
    required += s.required;
    if (have < s.required) short = true;
  }
  const warned = conflicts.some((c) => c.kind !== "unfilled" && c.shiftIds.some((id) => ids.has(id)));
  return { filled, required, level: short ? "short" : warned ? "warn" : "ok" };
}

/** A conflict as a heading and a sentence, the way an owner would say it. */
export function describeConflict(c: Conflict, input: RulesInput): { title: string; detail: string } {
  const shift = (id: string) => input.shifts.find((s) => s.id === id);
  const name = (id: string) => input.staff.find((s) => s.id === id)?.name ?? "Someone";

  if (c.kind === "unfilled") {
    const s = shift(c.shiftId);
    if (!s) return { title: "Open shift", detail: "A shift needs more people." };
    return {
      title: `Open, ${dayName(s.startsAt)}`,
      detail: `${s.label} ${formatRange(s)} needs ${c.missing} more ${c.missing === 1 ? "person" : "people"} (${c.required - c.missing} of ${c.required} filled).`,
    };
  }
  if (c.kind === "hours") {
    return {
      title: `${name(c.staffId)}, this week`,
      detail: `${formatHours(c.hours * 60)} scheduled. The weekly limit for ${name(c.staffId)} is ${formatHours(c.maxHours * 60)}.`,
    };
  }
  const a = shift(c.shiftIds[0]);
  const b = shift(c.shiftIds[1]);
  if (!a || !b) return { title: name(c.staffId), detail: "Two shifts clash." };
  if (c.kind === "overlap") {
    return {
      title: `${name(c.staffId)}, ${dayName(b.startsAt)}`,
      detail: `${formatRange(a)} and ${formatRange(b)} overlap by ${formatHours(c.minutes)}. One person cannot work both.`,
    };
  }
  return {
    title: `${name(c.staffId)}, ${dayName(a.startsAt)}`,
    detail: `${formatRange(a)} shift ends ${formatHours(c.gapMinutes)} before the ${dayName(b.startsAt)} ${formatRange(b)} shift. Your rest rule is ${formatHours(c.restHours * 60)}.`,
  };
}
