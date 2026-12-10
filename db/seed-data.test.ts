import { describe, expect, it } from "vitest";
import { applyOps, evaluate, introducedConflicts, type RulesInput } from "../src/lib/rules";
import { SEED_BUSINESS, SEED_STAFF, SEED_WEEKS, TEMPLATE_WEEK_0, TEMPLATE_WEEK_1 } from "./seed-data";

function inputFor(weekStart: string): RulesInput {
  const shifts = SEED_WEEKS.flatMap((w) => w.shifts);
  return {
    staff: SEED_STAFF.map(({ id, name, role, maxHours }) => ({ id, name, role, maxHours })),
    shifts: shifts.map(({ id, label, role, required, startsAt, endsAt }) => ({ id, label, role, required, startsAt, endsAt })),
    assignments: shifts.flatMap((s) => s.staffIds.map((staffId) => ({ shiftId: s.id, staffId }))),
    restHours: SEED_BUSINESS.restHours,
    weekStart,
  };
}
const id = (name: string) => SEED_STAFF.find((s) => s.name === name)!.id;
const shiftOn = (weekStart: string, weekday: number, label: string) =>
  SEED_WEEKS.find((w) => w.startDate === weekStart)!.shifts.filter((s) => s.label === label)[
    label === "Night" ? weekday - 4 : weekday
  ]!;

describe("the seeded pharmacy", () => {
  it("has 8 staff", () => {
    expect(SEED_STAFF).toHaveLength(8);
  });

  it("has a clean published week", () => {
    expect(evaluate(inputFor(TEMPLATE_WEEK_0))).toEqual([]);
  });

  it("has a draft week with exactly one gap and nothing else wrong", () => {
    const conflicts = evaluate(inputFor(TEMPLATE_WEEK_1));
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]).toMatchObject({ kind: "unfilled", missing: 1 });
    const open = shiftOn(TEMPLATE_WEEK_1, 3, "Morning");
    expect(conflicts[0]).toMatchObject({ shiftId: open.id });
  });

  it("demo step 2: Ravi on Tuesday evening raises the rest-gap conflict, and only that", () => {
    const before = inputFor(TEMPLATE_WEEK_1);
    const tueEvening = shiftOn(TEMPLATE_WEEK_1, 1, "Evening");
    const after = applyOps(before, [{ type: "assign", shiftId: tueEvening.id, staffId: id("Ravi") }]);
    expect(after.ok).toBe(true);
    if (!after.ok) return;
    const added = introducedConflicts(before, after.state);
    expect(added).toHaveLength(1);
    expect(added[0]).toMatchObject({ kind: "rest", staffId: id("Ravi"), gapMinutes: 480 });
  });

  it("demo step 4: Sunitha on Thursday morning fills the gap with no new conflict", () => {
    const before = inputFor(TEMPLATE_WEEK_1);
    const thuMorning = shiftOn(TEMPLATE_WEEK_1, 3, "Morning");
    const after = applyOps(before, [{ type: "assign", shiftId: thuMorning.id, staffId: id("Sunitha") }]);
    expect(after.ok).toBe(true);
    if (!after.ok) return;
    expect(evaluate(after.state)).toEqual([]);
  });

  it("includes overnight shifts", () => {
    const night = shiftOn(TEMPLATE_WEEK_1, 4, "Night");
    expect(night.startsAt).toBe("2026-12-18T23:00");
    expect(night.endsAt).toBe("2026-12-19T07:00");
  });
});
