import "server-only";
import { and, asc, eq, gte, inArray, lt } from "drizzle-orm";
import { randomBytes } from "node:crypto";
import type { PublishedShift, WeekSnapshot } from "../../db/schema";
import { TEMPLATE_SLUG, TEMPLATE_WEEK_0 } from "../../db/seed-data";
import { currentWeekStart } from "@/lib/dates";
import { addDays, fromMinutes, toMinutes, type RulesInput } from "@/lib/rules";
import { db, schema, transact, type Db } from "./db";

const { assignments, businesses, shiftTemplates, shifts, staff, swaps, weeks } = schema;

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type Executor = Db | Tx;

/** Postgres gives "2026-12-14 07:00:00"; the rules use "2026-12-14T07:00". */
export const toLocal = (pg: string) => pg.replace(" ", "T").slice(0, 16);
export const toPg = (local: string) => `${local.replace("T", " ")}:00`;

export type BoardStaff = {
  id: string;
  name: string;
  role: string;
  maxHours: number;
  linkToken: string;
  removed: boolean;
};
export type BoardShift = {
  id: string;
  label: string;
  role: string | null;
  required: number;
  startsAt: string;
  endsAt: string;
  sort: number;
};
export type BoardAssignment = { id: string; shiftId: string; staffId: string };
export type BoardSwap = { id: string; shiftId: string; fromStaffId: string; toStaffId: string; label: string; startsAt: string; endsAt: string };
export type BoardData = {
  business: { id: string; slug: string; name: string; restHours: number };
  weekStart: string;
  status: "draft" | "published";
  publishedAt: string | null;
  staff: BoardStaff[];
  /** The week's shifts plus one day either side, so rest gaps across the week edge are caught. */
  shifts: BoardShift[];
  assignments: BoardAssignment[];
  swaps: BoardSwap[];
  canCopyLastWeek: boolean;
  hasTemplates: boolean;
};

export async function getBusiness(slug: string) {
  const [row] = await db().select().from(businesses).where(eq(businesses.slug, slug)).limit(1);
  return row ?? null;
}

export async function loadWeekRows(x: Executor, businessId: string, weekStart: string) {
  const from = toPg(`${addDays(weekStart, -1)}T00:00`);
  const to = toPg(`${addDays(weekStart, 8)}T00:00`);
  const shiftRows = await x
    .select()
    .from(shifts)
    .where(and(eq(shifts.businessId, businessId), gte(shifts.startsAt, from), lt(shifts.startsAt, to)))
    .orderBy(asc(shifts.startsAt), asc(shifts.sort));
  const ids = shiftRows.map((s) => s.id);
  const assignmentRows = ids.length
    ? await x.select().from(assignments).where(inArray(assignments.shiftId, ids)).orderBy(asc(assignments.createdAt), asc(assignments.id))
    : [];
  const staffRows = await x.select().from(staff).where(eq(staff.businessId, businessId)).orderBy(asc(staff.sort), asc(staff.name));
  return { shiftRows, assignmentRows, staffRows };
}

/** The rule input for a week, straight from the database. Used by every action before it writes. */
export async function loadRulesInput(x: Executor, business: { id: string; restHours: number }, weekStart: string) {
  const rows = await loadWeekRows(x, business.id, weekStart);
  const assigned = new Set(rows.assignmentRows.map((a) => a.staffId));
  const input: RulesInput = {
    staff: rows.staffRows
      .filter((s) => !s.removedAt || assigned.has(s.id))
      .map((s) => ({ id: s.id, name: s.name, role: s.role, maxHours: s.maxHours })),
    shifts: rows.shiftRows.map((s) => ({
      id: s.id,
      label: s.label,
      role: s.role,
      required: s.required,
      startsAt: toLocal(s.startsAt),
      endsAt: toLocal(s.endsAt),
    })),
    assignments: rows.assignmentRows.map((a) => ({ shiftId: a.shiftId, staffId: a.staffId })),
    restHours: business.restHours,
    weekStart,
  };
  return { input, ...rows };
}

export async function loadBoard(slug: string, weekStart: string): Promise<BoardData | null> {
  const business = await getBusiness(slug);
  if (!business) return null;
  const d = db();
  const [{ shiftRows, assignmentRows, staffRows }, weekRows, swapRows, templateRows, previous] = await Promise.all([
    loadWeekRows(d, business.id, weekStart),
    d.select().from(weeks).where(and(eq(weeks.businessId, business.id), eq(weeks.startDate, weekStart))).limit(1),
    // Open swap requests for any week, so one asked on this week's shift is seen while planning the next.
    d
      .select({ id: swaps.id, toStaff: swaps.toStaff, fromStaff: assignments.staffId, shiftId: shifts.id, label: shifts.label, startsAt: shifts.startsAt, endsAt: shifts.endsAt })
      .from(swaps)
      .innerJoin(assignments, eq(assignments.id, swaps.fromAssignment))
      .innerJoin(shifts, eq(shifts.id, assignments.shiftId))
      .where(and(eq(swaps.businessId, business.id), eq(swaps.status, "asked")))
      .orderBy(asc(swaps.createdAt)),
    d.select({ id: shiftTemplates.id }).from(shiftTemplates).where(eq(shiftTemplates.businessId, business.id)).limit(1),
    d
      .select({ id: shifts.id })
      .from(shifts)
      .where(
        and(
          eq(shifts.businessId, business.id),
          gte(shifts.startsAt, toPg(`${addDays(weekStart, -7)}T00:00`)),
          lt(shifts.startsAt, toPg(`${weekStart}T00:00`)),
        ),
      )
      .limit(1),
  ]);
  const assigned = new Set(assignmentRows.map((a) => a.staffId));
  const week = weekRows[0];
  return {
    business: { id: business.id, slug: business.slug, name: business.name, restHours: business.restHours },
    weekStart,
    status: week?.status ?? "draft",
    publishedAt: week?.publishedAt?.toISOString() ?? null,
    staff: staffRows
      .filter((s) => !s.removedAt || assigned.has(s.id))
      .map((s) => ({ id: s.id, name: s.name, role: s.role, maxHours: s.maxHours, linkToken: s.linkToken, removed: Boolean(s.removedAt) })),
    shifts: shiftRows.map((s) => ({
      id: s.id,
      label: s.label,
      role: s.role,
      required: s.required,
      startsAt: toLocal(s.startsAt),
      endsAt: toLocal(s.endsAt),
      sort: s.sort,
    })),
    assignments: assignmentRows.map((a) => ({ id: a.id, shiftId: a.shiftId, staffId: a.staffId })),
    swaps: swapRows.map((s) => ({ id: s.id, shiftId: s.shiftId, fromStaffId: s.fromStaff, toStaffId: s.toStaff, label: s.label, startsAt: toLocal(s.startsAt), endsAt: toLocal(s.endsAt) })),
    canCopyLastWeek: previous.length > 0,
    hasTemplates: templateRows.length > 0,
  };
}

/** One shift with who is on it, for the shift page and modal. */
export async function loadShift(slug: string, shiftId: string) {
  const business = await getBusiness(slug);
  if (!business) return null;
  const [row] = await db().select().from(shifts).where(and(eq(shifts.id, shiftId), eq(shifts.businessId, business.id))).limit(1);
  if (!row) return null;
  const people = await db()
    .select({ id: staff.id, name: staff.name, role: staff.role })
    .from(assignments)
    .innerJoin(staff, eq(staff.id, assignments.staffId))
    .where(eq(assignments.shiftId, row.id))
    .orderBy(asc(assignments.createdAt));
  const roles = await db().selectDistinct({ role: staff.role }).from(staff).where(eq(staff.businessId, business.id));
  return {
    business: { slug: business.slug, name: business.name },
    shift: { id: row.id, label: row.label, role: row.role, required: row.required, startsAt: toLocal(row.startsAt), endsAt: toLocal(row.endsAt) },
    people,
    roles: roles.map((r) => r.role).sort(),
  };
}

/** Freezes what staff will see for a week. Called at publish time. */
export async function buildSnapshot(x: Executor, businessId: string, weekStart: string): Promise<WeekSnapshot> {
  const from = toPg(`${weekStart}T00:00`);
  const to = toPg(`${addDays(weekStart, 7)}T00:00`);
  const shiftRows = await x
    .select()
    .from(shifts)
    .where(and(eq(shifts.businessId, businessId), gte(shifts.startsAt, from), lt(shifts.startsAt, to)))
    .orderBy(asc(shifts.startsAt), asc(shifts.sort));
  const ids = shiftRows.map((s) => s.id);
  const rows = ids.length ? await x.select().from(assignments).where(inArray(assignments.shiftId, ids)).orderBy(asc(assignments.createdAt)) : [];
  const out: PublishedShift[] = shiftRows.map((s) => ({
    shiftId: s.id,
    label: s.label,
    startsAt: toLocal(s.startsAt),
    endsAt: toLocal(s.endsAt),
    staffIds: rows.filter((a) => a.shiftId === s.id).map((a) => a.staffId),
  }));
  return { shifts: out };
}

/** A published week going back to draft: staff keep seeing the last published version. */
export async function markEdited(x: Executor, businessId: string, weekStart: string) {
  await x
    .insert(weeks)
    .values({ businessId, startDate: weekStart, status: "draft" })
    .onConflictDoUpdate({ target: [weeks.businessId, weeks.startDate], set: { status: "draft" } });
}

const token = () => randomBytes(16).toString("base64url");
const shiftDate = (local: string, days: number) => fromMinutes(toMinutes(local) + days * 1440);

/**
 * Gives a demo visitor a private copy of the seeded pharmacy, with the template's weeks moved
 * so the published week is this week and the draft week is next week.
 */
export async function cloneDemoBusiness(): Promise<{ id: string; slug: string }> {
  const d = db();
  const [template] = await d.select().from(businesses).where(eq(businesses.slug, TEMPLATE_SLUG)).limit(1);
  if (!template) throw new Error("The demo template is missing. Have the migrations been applied?");
  const offsetDays = (toMinutes(currentWeekStart()) - toMinutes(TEMPLATE_WEEK_0)) / 1440;

  const [staffRows, templateRows, shiftRows, weekRows] = await Promise.all([
    d.select().from(staff).where(eq(staff.businessId, template.id)),
    d.select().from(shiftTemplates).where(eq(shiftTemplates.businessId, template.id)),
    d.select().from(shifts).where(eq(shifts.businessId, template.id)),
    d.select().from(weeks).where(eq(weeks.businessId, template.id)),
  ]);
  const assignmentRows = shiftRows.length
    ? await d.select().from(assignments).where(inArray(assignments.shiftId, shiftRows.map((s) => s.id)))
    : [];

  const slug = `demo-${randomBytes(5).toString("hex")}`;
  const staffMap = new Map(staffRows.map((s) => [s.id, crypto.randomUUID()]));
  const shiftMap = new Map(shiftRows.map((s) => [s.id, crypto.randomUUID()]));

  return transact(async (tx) => {
    const [created] = await tx
      .insert(businesses)
      .values({ slug, name: template.name, restHours: template.restHours, weekStarts: template.weekStarts })
      .returning({ id: businesses.id });
    const businessId = created!.id;
    await tx.insert(staff).values(
      staffRows.map((s) => ({
        id: staffMap.get(s.id)!,
        businessId,
        name: s.name,
        role: s.role,
        maxHours: s.maxHours,
        sort: s.sort,
        linkToken: token(),
      })),
    );
    if (templateRows.length) {
      await tx.insert(shiftTemplates).values(templateRows.map((t) => ({ ...t, id: crypto.randomUUID(), businessId })));
    }
    if (shiftRows.length) {
      await tx.insert(shifts).values(
        shiftRows.map((s) => ({
          id: shiftMap.get(s.id)!,
          businessId,
          label: s.label,
          role: s.role,
          required: s.required,
          sort: s.sort,
          startsAt: toPg(shiftDate(toLocal(s.startsAt), offsetDays)),
          endsAt: toPg(shiftDate(toLocal(s.endsAt), offsetDays)),
        })),
      );
    }
    if (assignmentRows.length) {
      await tx.insert(assignments).values(
        // Seed ids are sequential, so sorting by id and spacing the timestamps keeps the chip order.
        assignmentRows
          .slice()
          .sort((a, b) => a.id.localeCompare(b.id))
          .map((a, i) => ({
            shiftId: shiftMap.get(a.shiftId)!,
            staffId: staffMap.get(a.staffId)!,
            createdBy: "seed",
            createdAt: new Date(Date.now() - 60_000 + i),
          })),
      );
    }
    for (const w of weekRows) {
      const startDate = addDays(w.startDate, offsetDays);
      await tx.insert(weeks).values({
        businessId,
        startDate,
        status: w.status,
        publishedAt: w.status === "published" ? new Date() : null,
        snapshot: w.status === "published" ? await buildSnapshot(tx, businessId, startDate) : null,
      });
    }
    return { id: businessId, slug };
  });
}

/** Deletes demo copies older than the cut-off. The template is never touched. */
export async function deleteOldDemos(olderThanHours: number): Promise<number> {
  const cutoff = new Date(Date.now() - olderThanHours * 3600_000);
  const gone = await db()
    .delete(businesses)
    .where(and(eq(businesses.isTemplate, false), lt(businesses.createdAt, cutoff)))
    .returning({ id: businesses.id });
  return gone.length;
}

export type StaffSchedule = {
  business: { id: string; name: string };
  me: { id: string; name: string; role: string };
  colleagues: { id: string; name: string }[];
  weeks: {
    startDate: string;
    publishedAt: string;
    shifts: {
      shiftId: string;
      label: string;
      startsAt: string;
      endsAt: string;
      with: string[];
      assignmentId: string | null;
      swap: { toName: string; status: "asked" | "approved" | "declined" } | null;
    }[];
  }[];
};

/** Everything a staff link shows. Read only from published snapshots. */
export async function loadStaffScheduleUncached(linkToken: string, fromWeek: string): Promise<StaffSchedule | null> {
  const d = db();
  const [me] = await d.select().from(staff).where(eq(staff.linkToken, linkToken)).limit(1);
  if (!me || me.removedAt) return null;
  const [business] = await d.select().from(businesses).where(eq(businesses.id, me.businessId)).limit(1);
  if (!business) return null;
  const [everyone, weekRows, mine] = await Promise.all([
    d.select({ id: staff.id, name: staff.name, removedAt: staff.removedAt }).from(staff).where(eq(staff.businessId, business.id)).orderBy(asc(staff.sort)),
    d.select().from(weeks).where(and(eq(weeks.businessId, business.id), gte(weeks.startDate, fromWeek))).orderBy(asc(weeks.startDate)),
    d.select().from(assignments).where(eq(assignments.staffId, me.id)),
  ]);
  const swapRows = mine.length
    ? await d.select().from(swaps).where(inArray(swaps.fromAssignment, mine.map((a) => a.id))).orderBy(asc(swaps.createdAt))
    : [];
  const nameOf = new Map(everyone.map((s) => [s.id, s.name]));
  const liveByShift = new Map(mine.map((a) => [a.shiftId, a.id]));
  return {
    business: { id: business.id, name: business.name },
    me: { id: me.id, name: me.name, role: me.role },
    colleagues: everyone.filter((s) => s.id !== me.id && !s.removedAt).map((s) => ({ id: s.id, name: s.name })),
    weeks: weekRows.flatMap((w) => {
      if (!w.snapshot || !w.publishedAt) return [];
      return [
        {
          startDate: w.startDate,
          publishedAt: w.publishedAt.toISOString(),
          shifts: w.snapshot.shifts
            .filter((s) => s.staffIds.includes(me.id))
            .map((s) => {
              const assignmentId = liveByShift.get(s.shiftId) ?? null;
              const swap = assignmentId ? swapRows.filter((x) => x.fromAssignment === assignmentId).at(-1) : undefined;
              return {
                shiftId: s.shiftId,
                label: s.label,
                startsAt: s.startsAt,
                endsAt: s.endsAt,
                with: s.staffIds.filter((id) => id !== me.id).map((id) => nameOf.get(id) ?? "Someone"),
                assignmentId,
                swap: swap ? { toName: nameOf.get(swap.toStaff) ?? "Someone", status: swap.status } : null,
              };
            }),
        },
      ];
    }),
  };
}
