import { describe, expect, it } from "vitest";
import { fuzzyScore, parseShiftCommand } from "./command";
import { shiftTimes, weekDays } from "./rules";

const staff = ["Ravi", "Lakshmi", "Kiran", "Anil", "Sunitha", "Prasad", "Meena", "Farhan"].map((name) => ({ id: name.toLowerCase(), name }));
const shifts = weekDays("2026-12-14").flatMap((day, i) => [
  { id: `m${i}`, label: "Morning", startsAt: shiftTimes(day, "07:00", "15:00").startsAt },
  { id: `e${i}`, label: "Evening", startsAt: shiftTimes(day, "15:00", "23:00").startsAt },
  ...(i === 4 || i === 5 ? [{ id: `n${i}`, label: "Night", startsAt: shiftTimes(day, "23:00", "07:00").startsAt }] : []),
]);
const top = (text: string) => parseShiftCommand(text, staff, shifts)[0];

describe("fuzzyScore", () => {
  it("ranks exact, prefix, substring and typo matches in that order", () => {
    const scores = [fuzzyScore("sunitha", "Sunitha"), fuzzyScore("sun", "Sunitha"), fuzzyScore("nith", "Sunitha"), fuzzyScore("sunita", "Sunitha")];
    expect(scores[0]).toBe(1);
    expect(scores[1]!).toBeGreaterThan(scores[2]!);
    expect(scores[2]!).toBeGreaterThan(scores[3]!);
    expect(scores[3]!).toBeGreaterThan(0);
  });
  it("rejects unrelated words", () => {
    expect(fuzzyScore("zebra", "Sunitha")).toBe(0);
    expect(fuzzyScore("", "Sunitha")).toBe(0);
  });
});

describe("parseShiftCommand", () => {
  it("understands the demo command", () => {
    expect(top("assign Sunitha thu morning")).toMatchObject({ verb: "assign", staff: { id: "sunitha" }, shift: { id: "m3" } });
  });
  it("accepts filler words, any order and full day names", () => {
    expect(top("assign sunitha to thursday morning")).toMatchObject({ staff: { id: "sunitha" }, shift: { id: "m3" } });
    expect(top("thu morning sunitha")).toMatchObject({ verb: "assign", staff: { id: "sunitha" }, shift: { id: "m3" } });
  });
  it("forgives typos and short forms", () => {
    expect(top("assign sunita thurs am")).toMatchObject({ staff: { id: "sunitha" }, shift: { id: "m3" } });
    expect(top("add laks tue pm")).toMatchObject({ staff: { id: "lakshmi" }, shift: { id: "e1" } });
    expect(top("assign prasd fri night")).toMatchObject({ staff: { id: "prasad" }, shift: { id: "n4" } });
  });
  it("understands unassign", () => {
    expect(top("remove ravi mon morning")).toMatchObject({ verb: "unassign", staff: { id: "ravi" }, shift: { id: "m0" } });
  });
  it("lists every shift that fits when the command is vague", () => {
    const r = parseShiftCommand("assign anil morning", staff, shifts, 20);
    expect(r).toHaveLength(7);
    expect(r.every((c) => c.shift.label === "Morning" && c.staff.id === "anil")).toBe(true);
  });
  it("returns nothing without a name, or for a name nobody has", () => {
    expect(parseShiftCommand("assign thu morning", staff, shifts)).toEqual([]);
    expect(parseShiftCommand("assign zebra thu morning", staff, shifts)).toEqual([]);
  });
  it("does not mistake Sunitha for Sunday", () => {
    expect(top("sunitha sun evening")).toMatchObject({ staff: { id: "sunitha" }, shift: { id: "e6" } });
  });
});
