/**
 * The Cmd+K language: "assign Sunitha thu morning". Pure and unit tested.
 * Words can come in any order, names are matched fuzzily, and every result is a concrete
 * person-and-shift pair the palette can preview against the rules before running it.
 */
import { DAY_NAMES, dateOf, weekdayIndex } from "./rules";

export type CommandStaff = { id: string; name: string };
export type CommandShift = { id: string; label: string; startsAt: string };
export type ShiftCommand = { verb: "assign" | "unassign"; staff: CommandStaff; shift: CommandShift; score: number };

function levenshtein(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]!;
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const keep = row[j]!;
      row[j] = Math.min(row[j]! + 1, row[j - 1]! + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = keep;
    }
  }
  return row[b.length]!;
}

/** 0 (no match) to 1 (exact). Prefixes beat substrings, which beat typos. */
export function fuzzyScore(query: string, target: string): number {
  const q = query.toLowerCase().trim();
  const t = target.toLowerCase().trim();
  if (!q) return 0;
  if (q === t) return 1;
  if (t.startsWith(q)) return 0.9;
  if (t.includes(q)) return 0.7;
  if (q.length >= 3) {
    const distance = Math.min(levenshtein(q, t), levenshtein(q, t.slice(0, q.length)));
    const allowed = q.length >= 6 ? 2 : 1;
    if (distance <= allowed) return 0.65 - distance * 0.1;
  }
  let at = 0;
  for (const ch of t) if (ch === q[at]) at++;
  if (at === q.length && q.length >= 2 && t[0] === q[0]) return 0.4;
  return 0;
}

const ASSIGN = new Set(["assign", "add", "put", "schedule", "give"]);
const UNASSIGN = new Set(["unassign", "remove", "clear", "drop", "free"]);
const FILLER = new Set(["to", "on", "the", "for", "at", "from", "shift", "in"]);
const BAND_ALIASES: Record<string, string> = { am: "morning", pm: "evening", eve: "evening", day: "morning", overnight: "night" };

const DAY_ABBREVIATIONS: Record<string, number> = { tues: 1, weds: 2, thur: 3, thurs: 3 };

function dayFromWord(word: string): number | null {
  if (word in DAY_ABBREVIATIONS) return DAY_ABBREVIATIONS[word]!;
  if (word.length < 3) return null;
  const at = DAY_NAMES.findIndex((d) => d.toLowerCase().startsWith(word));
  return at === -1 ? null : at;
}

export function parseShiftCommand(text: string, staff: readonly CommandStaff[], shifts: readonly CommandShift[], limit = 6): ShiftCommand[] {
  const words = text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  let verb: "assign" | "unassign" = "assign";
  const dayWords: { word: string; day: number }[] = [];
  const bandWords: string[] = [];
  const nameWords: string[] = [];
  const labels = [...new Set(shifts.map((s) => s.label.toLowerCase()))];

  words.forEach((raw, index) => {
    if (index === 0 && ASSIGN.has(raw)) return;
    if (index === 0 && UNASSIGN.has(raw)) {
      verb = "unassign";
      return;
    }
    if (FILLER.has(raw)) return;
    const word = BAND_ALIASES[raw] ?? raw;
    const asDay = dayFromWord(word);
    if (asDay !== null) {
      dayWords.push({ word, day: asDay });
      return;
    }
    if (labels.some((l) => fuzzyScore(word, l) >= 0.55)) {
      bandWords.push(word);
      return;
    }
    nameWords.push(word);
  });

  // "assign sun thu morning": with no other name, the first day-like word is a person (Sunitha).
  if (nameWords.length === 0 && dayWords.length > 1) nameWords.push(dayWords.shift()!.word);
  const day = dayWords.at(-1)?.day ?? null;
  if (nameWords.length === 0) return [];
  const query = nameWords.join(" ");
  const people = staff
    .map((s) => ({ staff: s, score: Math.max(fuzzyScore(query, s.name), ...nameWords.map((w) => fuzzyScore(w, s.name))) }))
    .filter((p) => p.score > 0)
    .sort((a, b) => b.score - a.score || a.staff.name.localeCompare(b.staff.name));

  const out: ShiftCommand[] = [];
  for (const person of people) {
    for (const shift of shifts) {
      if (day !== null && weekdayIndex(dateOf(shift.startsAt)) !== day) continue;
      const band = bandWords.length ? Math.max(...bandWords.map((w) => fuzzyScore(w, shift.label))) : 0.5;
      if (bandWords.length && band < 0.55) continue;
      // A command that names both the day and the shift outranks a vaguer one.
      const score = person.score * 2 + band + (day !== null ? 0.5 : 0);
      out.push({ verb, staff: person.staff, shift, score });
    }
  }
  return out.sort((a, b) => b.score - a.score || a.shift.startsAt.localeCompare(b.shift.startsAt)).slice(0, limit);
}
