import { describe, expect, it } from "vitest";
import {
  type Assignment,
  type RulesInput,
  type Shift,
  type Staff,
  applyOps,
  canAssign,
  coverageForDay,
  crossesMidnight,
  describeConflict,
  durationMinutes,
  evaluate,
  formatRange,
  introducedConflicts,
  OpSchema,
  shiftTimes,
  ShiftSchema,
  weekStartOf,
} from "./rules";

const WEEK = "2026-12-14"; // a Monday

function staff(id: string, over: Partial<Staff> = {}): Staff {
  return { id, name: id[0]!.toUpperCase() + id.slice(1), role: "Assistant", maxHours: 40, ...over };
}

function shift(
  id: string,
  day: string,
  start: string,
  end: string,
  over: Partial<Shift> = {},
): Shift {
  return { id, label: "Shift", role: null, required: 1, ...shiftTimes(day, start, end), ...over };
}

function input(over: Partial<RulesInput>): RulesInput {
  return { staff: [], shifts: [], assignments: [], restHours: 10, weekStart: WEEK, ...over };
}

const on = (shiftId: string, staffId: string): Assignment => ({ shiftId, staffId });

describe("shift times", () => {
  it("keeps a day shift on one date", () => {
    const t = shiftTimes("2026-12-14", "07:00", "15:00");
    expect(t).toEqual({ startsAt: "2026-12-14T07:00", endsAt: "2026-12-14T15:00" });
    expect(durationMinutes(t)).toBe(480);
    expect(crossesMidnight(t)).toBe(false);
  });

  it("rolls an overnight shift into the next day", () => {
    const t = shiftTimes("2026-12-18", "23:00", "07:00");
    expect(t.endsAt).toBe("2026-12-19T07:00");
    expect(durationMinutes(t)).toBe(480);
    expect(crossesMidnight(t)).toBe(true);
  });

  it("rolls over a month and year boundary", () => {
    expect(shiftTimes("2026-12-31", "22:00", "06:00").endsAt).toBe("2027-01-01T06:00");
  });

  it("treats a shift ending exactly at midnight as not crossing", () => {
    const t = shiftTimes("2026-12-14", "16:00", "00:00");
    expect(t.endsAt).toBe("2026-12-15T00:00");
    expect(crossesMidnight(t)).toBe(false);
  });

  it("rejects a shift that ends before it starts or runs past 16 hours", () => {
    const base = { id: "x", label: "X", role: null, required: 1 };
    expect(
      ShiftSchema.safeParse({ ...base, startsAt: "2026-12-14T15:00", endsAt: "2026-12-14T07:00" })
        .success,
    ).toBe(false);
    expect(
      ShiftSchema.safeParse({ ...base, startsAt: "2026-12-14T07:00", endsAt: "2026-12-15T07:00" })
        .success,
    ).toBe(false);
    expect(
      ShiftSchema.safeParse({ ...base, startsAt: "2026-12-14T07:00", endsAt: "2026-12-14T15:00" })
        .success,
    ).toBe(true);
  });

  it("formats ranges the way a roster reads", () => {
    expect(formatRange(shiftTimes("2026-12-14", "07:00", "15:00"))).toBe("7am–3pm");
    expect(formatRange(shiftTimes("2026-12-14", "15:30", "23:00"))).toBe("3:30pm–11pm");
    expect(formatRange(shiftTimes("2026-12-14", "23:00", "07:00"))).toBe("11pm–7am");
  });

  it("finds the Monday of any date", () => {
    expect(weekStartOf("2026-12-14")).toBe("2026-12-14");
    expect(weekStartOf("2026-12-17")).toBe("2026-12-14");
    expect(weekStartOf("2026-12-20")).toBe("2026-12-14");
    expect(weekStartOf("2026-12-21")).toBe("2026-12-21");
  });
});

describe("overlap", () => {
  it("flags one person on two shifts at the same time", () => {
    const r = evaluate(
      input({
        staff: [staff("ravi")],
        shifts: [shift("a", "2026-12-14", "07:00", "15:00"), shift("b", "2026-12-14", "12:00", "20:00")],
        assignments: [on("a", "ravi"), on("b", "ravi")],
      }),
    );
    const overlap = r.filter((c) => c.kind === "overlap");
    expect(overlap).toHaveLength(1);
    expect(overlap[0]).toMatchObject({ staffId: "ravi", shiftIds: ["a", "b"], minutes: 180 });
  });

  it("does not flag two different people on the same shift time", () => {
    const r = evaluate(
      input({
        staff: [staff("ravi"), staff("kiran")],
        shifts: [shift("a", "2026-12-14", "07:00", "15:00", { required: 2 })],
        assignments: [on("a", "ravi"), on("a", "kiran")],
      }),
    );
    expect(r).toEqual([]);
  });

  it("sees an overnight shift overlapping the next morning", () => {
    const r = evaluate(
      input({
        staff: [staff("prasad")],
        shifts: [shift("n", "2026-12-18", "23:00", "07:00"), shift("m", "2026-12-19", "06:00", "14:00")],
        assignments: [on("n", "prasad"), on("m", "prasad")],
      }),
    );
    expect(r.filter((c) => c.kind === "overlap")).toHaveLength(1);
  });
});

describe("rest gap", () => {
  const base = {
    staff: [staff("ravi")],
    shifts: [shift("tue-eve", "2026-12-15", "15:00", "23:00"), shift("wed-am", "2026-12-16", "07:00", "15:00")],
    assignments: [on("tue-eve", "ravi"), on("wed-am", "ravi")],
  };

  it("flags a closing shift followed by an opening shift", () => {
    const r = evaluate(input(base));
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({
      kind: "rest",
      staffId: "ravi",
      shiftIds: ["tue-eve", "wed-am"],
      gapMinutes: 480,
    });
  });

  it("uses the business's own rest rule", () => {
    expect(evaluate(input({ ...base, restHours: 8 }))).toEqual([]);
    expect(evaluate(input({ ...base, restHours: 0 }))).toEqual([]);
  });

  it("treats back-to-back shifts as one stretch, not a rest break", () => {
    const r = evaluate(
      input({
        staff: [staff("ravi")],
        shifts: [shift("a", "2026-12-14", "07:00", "15:00"), shift("b", "2026-12-14", "15:00", "23:00")],
        assignments: [on("a", "ravi"), on("b", "ravi")],
      }),
    );
    expect(r).toEqual([]);
  });

  it("measures rest from the true end of an overnight shift", () => {
    const r = evaluate(
      input({
        staff: [staff("prasad")],
        shifts: [shift("n", "2026-12-18", "23:00", "07:00"), shift("e", "2026-12-19", "15:00", "23:00")],
        assignments: [on("n", "prasad"), on("e", "prasad")],
      }),
    );
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ kind: "rest", gapMinutes: 480 });
  });

  it("checks against shifts just outside the week", () => {
    const r = evaluate(
      input({
        staff: [staff("kiran")],
        shifts: [shift("prev-sun", "2026-12-13", "15:00", "23:00"), shift("mon", "2026-12-14", "07:00", "15:00")],
        assignments: [on("prev-sun", "kiran"), on("mon", "kiran")],
      }),
    );
    expect(r.map((c) => c.kind)).toEqual(["rest"]);
  });

  it("explains itself in a sentence", () => {
    const i = input(base);
    const text = describeConflict(evaluate(i)[0]!, i);
    expect(text.title).toBe("Ravi, Tuesday");
    expect(text.detail).toBe(
      "3pm–11pm shift ends 8 hours before the Wednesday 7am–3pm shift. Your rest rule is 10 hours.",
    );
  });
});

describe("weekly hours", () => {
  const days = ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"];
  const shifts = days.map((d, i) => shift(`s${i}`, d, "07:00", "15:00"));

  it("allows hours up to the limit", () => {
    const r = evaluate(
      input({
        staff: [staff("ravi", { maxHours: 40 })],
        shifts,
        assignments: shifts.map((s) => on(s.id, "ravi")),
      }),
    );
    expect(r).toEqual([]);
  });

  it("flags hours over the limit", () => {
    const r = evaluate(
      input({
        staff: [staff("ravi", { maxHours: 32 })],
        shifts,
        assignments: shifts.map((s) => on(s.id, "ravi")),
      }),
    );
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ kind: "hours", staffId: "ravi", hours: 40, maxHours: 32 });
  });

  it("counts an overnight shift in the week it starts, and ignores neighbouring weeks", () => {
    const all = [
      ...shifts,
      shift("sun-night", "2026-12-20", "23:00", "07:00"),
      shift("next-mon", "2026-12-21", "15:00", "23:00"),
      shift("prev-sat", "2026-12-12", "07:00", "15:00"),
    ];
    const r = evaluate(
      input({
        staff: [staff("ravi", { maxHours: 48 })],
        shifts: all,
        assignments: all.filter((s) => s.id !== "s4").map((s) => on(s.id, "ravi")),
      }),
    );
    // 4 day shifts + the Sunday night = 40h in this week; 48 allowed.
    expect(r.filter((c) => c.kind === "hours")).toEqual([]);
  });
});

describe("unfilled shifts", () => {
  it("flags a shift under its headcount, but only inside the week", () => {
    const r = evaluate(
      input({
        staff: [staff("anil")],
        shifts: [
          shift("thu", "2026-12-17", "07:00", "15:00", { required: 2 }),
          shift("outside", "2026-12-21", "07:00", "15:00", { required: 2 }),
        ],
        assignments: [on("thu", "anil")],
      }),
    );
    expect(r).toEqual([
      expect.objectContaining({ kind: "unfilled", shiftId: "thu", missing: 1, required: 2 }),
    ]);
  });

  it("ignores assignments of people who are no longer staff", () => {
    const r = evaluate(
      input({
        staff: [],
        shifts: [shift("thu", "2026-12-17", "07:00", "15:00")],
        assignments: [on("thu", "gone")],
      }),
    );
    expect(r).toEqual([expect.objectContaining({ kind: "unfilled", missing: 1 })]);
  });
});

describe("canAssign", () => {
  const i = input({
    staff: [staff("ravi"), staff("lakshmi", { role: "Pharmacist" })],
    shifts: [
      shift("a", "2026-12-14", "07:00", "15:00"),
      shift("b", "2026-12-14", "12:00", "20:00"),
      shift("p", "2026-12-15", "07:00", "15:00", { role: "Pharmacist" }),
      shift("late", "2026-12-14", "15:00", "23:00"),
    ],
    assignments: [on("a", "ravi")],
  });

  it("refuses a duplicate", () => {
    expect(canAssign(i, "ravi", "a")).toMatchObject({ ok: false, reason: "duplicate" });
  });
  it("refuses a double booking", () => {
    expect(canAssign(i, "ravi", "b")).toMatchObject({ ok: false, reason: "overlap" });
  });
  it("allows the double booking when the clashing shift is the one being left", () => {
    expect(canAssign(i, "ravi", "b", { leavingShiftId: "a" })).toEqual({ ok: true });
  });
  it("refuses a role mismatch and allows a match", () => {
    expect(canAssign(i, "ravi", "p")).toMatchObject({ ok: false, reason: "role" });
    expect(canAssign(i, "lakshmi", "p")).toEqual({ ok: true });
  });
  it("allows a rest-gap problem: that is a warning, not a block", () => {
    expect(canAssign(i, "ravi", "late")).toEqual({ ok: true });
  });
  it("refuses unknown people and shifts", () => {
    expect(canAssign(i, "nobody", "a")).toMatchObject({ ok: false, reason: "missing" });
    expect(canAssign(i, "ravi", "nope")).toMatchObject({ ok: false, reason: "missing" });
  });
});

describe("applyOps", () => {
  const i = input({
    staff: [staff("ravi"), staff("kiran")],
    shifts: [shift("a", "2026-12-14", "07:00", "15:00"), shift("b", "2026-12-15", "07:00", "15:00")],
    assignments: [on("a", "ravi")],
  });

  it("assigns, unassigns and moves", () => {
    const r = applyOps(i, [
      { type: "unassign", shiftId: "a", staffId: "ravi" },
      { type: "assign", shiftId: "b", staffId: "ravi" },
      { type: "assign", shiftId: "a", staffId: "kiran" },
    ]);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.state.assignments).toEqual([on("b", "ravi"), on("a", "kiran")]);
    }
  });

  it("stops on a stale unassign so another tab's change is never overwritten", () => {
    const r = applyOps(i, [{ type: "unassign", shiftId: "a", staffId: "kiran" }]);
    expect(r).toMatchObject({ ok: false, reason: "stale" });
  });

  it("stops on a hard rule and leaves the input untouched", () => {
    const r = applyOps(i, [{ type: "assign", shiftId: "a", staffId: "ravi" }]);
    expect(r).toMatchObject({ ok: false, reason: "duplicate" });
    expect(i.assignments).toEqual([on("a", "ravi")]);
  });

  it("resizes a shift when the expected times still match", () => {
    const op = {
      type: "setTimes" as const,
      shiftId: "a",
      startsAt: "2026-12-14T07:00",
      endsAt: "2026-12-14T16:30",
      expectStartsAt: "2026-12-14T07:00",
      expectEndsAt: "2026-12-14T15:00",
    };
    const r = applyOps(i, [op]);
    expect(r.ok && r.state.shifts.find((s) => s.id === "a")?.endsAt).toBe("2026-12-14T16:30");
    const stale = applyOps(i, [{ ...op, expectEndsAt: "2026-12-14T14:00" }]);
    expect(stale).toMatchObject({ ok: false, reason: "stale" });
  });

  it("refuses a resize that double-books someone", () => {
    const j = input({
      ...i,
      shifts: [shift("a", "2026-12-14", "07:00", "15:00"), shift("b", "2026-12-14", "15:00", "23:00")],
      assignments: [on("a", "ravi"), on("b", "ravi")],
    });
    const r = applyOps(j, [
      {
        type: "setTimes",
        shiftId: "a",
        startsAt: "2026-12-14T07:00",
        endsAt: "2026-12-14T17:00",
        expectStartsAt: "2026-12-14T07:00",
        expectEndsAt: "2026-12-14T15:00",
      },
    ]);
    expect(r).toMatchObject({ ok: false, reason: "overlap" });
  });

  it("validates op shapes", () => {
    expect(OpSchema.safeParse({ type: "assign", shiftId: "a" }).success).toBe(false);
    expect(OpSchema.safeParse({ type: "assign", shiftId: "a", staffId: "b" }).success).toBe(true);
    expect(
      OpSchema.safeParse({
        type: "setTimes",
        shiftId: "a",
        startsAt: "14 Dec 7am",
        endsAt: "2026-12-14T15:00",
        expectStartsAt: "2026-12-14T07:00",
        expectEndsAt: "2026-12-14T15:00",
      }).success,
    ).toBe(false);
  });
});

describe("introducedConflicts", () => {
  it("returns only what a change adds", () => {
    const before = input({
      staff: [staff("ravi"), staff("anil")],
      shifts: [
        shift("tue-eve", "2026-12-15", "15:00", "23:00", { required: 1 }),
        shift("wed-am", "2026-12-16", "07:00", "15:00"),
        shift("thu-am", "2026-12-17", "07:00", "15:00", { required: 2 }),
      ],
      assignments: [on("tue-eve", "anil"), on("wed-am", "ravi"), on("thu-am", "anil")],
    });
    const after = applyOps(before, [{ type: "assign", shiftId: "tue-eve", staffId: "ravi" }]);
    expect(after.ok).toBe(true);
    if (!after.ok) return;
    const added = introducedConflicts(before, after.state);
    expect(added.map((c) => c.kind)).toEqual(["rest"]);
  });
});

describe("coverage", () => {
  const shifts = [
    shift("m", "2026-12-17", "07:00", "15:00", { required: 2 }),
    shift("e", "2026-12-17", "15:00", "23:00", { required: 1 }),
    shift("wed-e", "2026-12-16", "15:00", "23:00"),
  ];
  const people = [staff("anil"), staff("sunitha"), staff("meena")];

  it("is short when any shift that day is under headcount", () => {
    const i = input({ staff: people, shifts, assignments: [on("m", "anil"), on("e", "meena")] });
    expect(coverageForDay(i, evaluate(i), "2026-12-17")).toEqual({ filled: 2, required: 3, level: "short" });
  });

  it("is ok when every shift is staffed and clean", () => {
    const i = input({
      staff: people,
      shifts,
      assignments: [on("m", "anil"), on("m", "sunitha"), on("e", "meena")],
    });
    expect(coverageForDay(i, evaluate(i), "2026-12-17")).toEqual({ filled: 3, required: 3, level: "ok" });
  });

  it("is a warning when staffed but a rule is broken that day", () => {
    const i = input({
      staff: people,
      shifts,
      assignments: [on("m", "anil"), on("m", "sunitha"), on("e", "meena"), on("wed-e", "anil")],
    });
    expect(coverageForDay(i, evaluate(i), "2026-12-17").level).toBe("warn");
    expect(coverageForDay(i, evaluate(i), "2026-12-16").level).toBe("warn");
  });

  it("is empty for a day with no shifts", () => {
    const i = input({ staff: people, shifts });
    expect(coverageForDay(i, evaluate(i), "2026-12-19")).toEqual({ filled: 0, required: 0, level: "none" });
  });

  it("does not count extra people towards another shift's gap", () => {
    const i = input({
      staff: people,
      shifts,
      assignments: [on("e", "anil"), on("e", "meena"), on("m", "sunitha")],
    });
    expect(coverageForDay(i, evaluate(i), "2026-12-17")).toEqual({ filled: 2, required: 3, level: "short" });
  });
});
