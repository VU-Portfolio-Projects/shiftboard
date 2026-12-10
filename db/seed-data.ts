/**
 * The demo business, as data. `scripts/gen-seed-sql.ts` turns this into the seed migration,
 * and `seed-data.test.ts` proves the 60-second demo path against the real rules:
 * one open slot, Ravi to Tuesday evening breaks the rest rule, Sunitha fills Thursday morning cleanly.
 */
import { addDays, shiftTimes } from "../src/lib/rules";

export const TEMPLATE_SLUG = "sri-balaji-pharmacy";
export const TEMPLATE_BUSINESS_ID = "5b000000-0000-4000-8000-000000000001";
/** Monday of the template's published week. The draft week is the one after. */
export const TEMPLATE_WEEK_0 = "2026-12-07";
export const TEMPLATE_WEEK_1 = "2026-12-14";

const uuid = (group: number, n: number) =>
  `5b000000-0000-4000-8${String(group).padStart(3, "0")}-${String(n).padStart(12, "0")}`;

export const SEED_BUSINESS = {
  id: TEMPLATE_BUSINESS_ID,
  slug: TEMPLATE_SLUG,
  name: "Sri Balaji Pharmacy",
  restHours: 10,
  weekStarts: 1,
};

const people = [
  ["Ravi", "Pharmacist", 48],
  ["Lakshmi", "Pharmacist", 48],
  ["Kiran", "Assistant", 40],
  ["Anil", "Assistant", 40],
  ["Sunitha", "Cashier", 40],
  ["Prasad", "Pharmacist", 40],
  ["Meena", "Cashier", 40],
  ["Farhan", "Assistant", 24],
] as const;

export type SeedName = (typeof people)[number][0];

export const SEED_STAFF = people.map(([name, role, maxHours], i) => ({
  id: uuid(1, i + 1),
  name,
  role,
  maxHours,
  linkToken: `template-${name.toLowerCase()}`,
  sort: i,
}));

const BANDS = {
  Morning: { start: "07:00", end: "15:00", required: 2, sort: 0 },
  Evening: { start: "15:00", end: "23:00", required: 2, sort: 1 },
  Night: { start: "23:00", end: "07:00", required: 1, sort: 2 },
} as const;
type Band = keyof typeof BANDS;

/** Usual shifts per weekday (0 = Monday). The pharmacy stays open overnight on Friday and Saturday. */
export const SEED_TEMPLATES = Array.from({ length: 7 }, (_, weekday) =>
  (["Morning", "Evening", ...(weekday === 4 || weekday === 5 ? (["Night"] as const) : [])] as Band[]).map(
    (label) => ({ weekday, label, ...BANDS[label] }),
  ),
)
  .flat()
  .map((t, i) => ({
    id: uuid(2, i + 1),
    weekday: t.weekday,
    label: t.label as string,
    startTime: t.start as string,
    endTime: t.end as string,
    role: null as string | null,
    required: t.required as number,
    sort: t.sort as number,
  }));

type Roster = Record<Band, SeedName[][]>;

/**
 * The draft week. Nobody closes (ends 11pm) and then opens (7am) the next day, and the
 * night person gets a clear day after. Thursday morning has one open slot.
 */
const DRAFT: Roster = {
  //        Mon                Tue                Wed                Thu          Fri                  Sat                    Sun
  Morning: [["Ravi", "Kiran"], ["Anil", "Kiran"], ["Ravi", "Kiran"], ["Anil"], ["Ravi", "Sunitha"], ["Ravi", "Farhan"], ["Anil", "Farhan"]],
  Evening: [["Lakshmi", "Prasad"], ["Lakshmi", "Meena"], ["Lakshmi", "Meena"], ["Lakshmi", "Meena"], ["Kiran", "Meena"], ["Lakshmi", "Sunitha"], ["Meena", "Sunitha"]],
  Night: [[], [], [], [], ["Prasad"], ["Prasad"], []],
};

/** The published week before it: the same pattern with Thursday morning filled. */
const PUBLISHED: Roster = {
  ...DRAFT,
  Morning: DRAFT.Morning.map((names, day) => (day === 3 ? ["Anil", "Sunitha"] : names)) as SeedName[][],
};

function buildWeek(weekStart: string, roster: Roster, group: number) {
  const staffId = (name: SeedName) => SEED_STAFF.find((s) => s.name === name)!.id;
  let n = 0;
  return SEED_TEMPLATES.map((t) => {
    n += 1;
    const day = addDays(weekStart, t.weekday);
    return {
      id: uuid(group, n),
      label: t.label,
      role: t.role,
      required: t.required,
      sort: t.sort,
      ...shiftTimes(day, t.startTime, t.endTime),
      staffIds: (roster[t.label as Band][t.weekday] ?? []).map(staffId),
    };
  });
}

export const SEED_WEEKS = [
  { startDate: TEMPLATE_WEEK_0, status: "published" as const, shifts: buildWeek(TEMPLATE_WEEK_0, PUBLISHED, 3) },
  { startDate: TEMPLATE_WEEK_1, status: "draft" as const, shifts: buildWeek(TEMPLATE_WEEK_1, DRAFT, 4) },
];

export const seedAssignmentId = (weekIndex: number, n: number) => uuid(5 + weekIndex, n);
