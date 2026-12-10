import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const WEEK_STATUSES = ["draft", "published"] as const;
export const SWAP_STATUSES = ["asked", "approved", "declined"] as const;

/** What staff see on their link: frozen at publish time, so later draft edits never leak. */
export type PublishedShift = {
  shiftId: string;
  label: string;
  startsAt: string;
  endsAt: string;
  staffIds: string[];
};
export type WeekSnapshot = { shifts: PublishedShift[] };

export const businesses = pgTable("businesses", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  // Minimum hours between the end of one shift and the start of the next.
  restHours: integer("rest_hours").notNull().default(10),
  // 1 = Monday. Kept from the data model; the board is Monday-first today.
  weekStarts: integer("week_starts").notNull().default(1),
  // The seeded pharmacy is the template. Every demo visitor gets a private copy of it.
  isTemplate: boolean("is_template").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const staff = pgTable(
  "staff",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    role: text("role").notNull(),
    maxHours: integer("max_hours").notNull().default(40),
    // Unguessable token for the personal schedule link, /s/<token>.
    linkToken: text("link_token").notNull().unique(),
    sort: integer("sort").notNull().default(0),
    // Removed staff keep their row so past weeks still show their name.
    removedAt: timestamp("removed_at", { withTimezone: true }),
  },
  (t) => [index("staff_business_idx").on(t.businessId)],
);

/** The usual shifts for a weekday. A new week can be started from these. */
export const shiftTemplates = pgTable(
  "shift_templates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    // 0 = Monday … 6 = Sunday
    weekday: integer("weekday").notNull(),
    label: text("label").notNull(),
    startTime: text("start_time").notNull(), // "07:00"
    endTime: text("end_time").notNull(), // "15:00"; at or before start means next day
    role: text("role"),
    required: integer("required").notNull().default(1),
    sort: integer("sort").notNull().default(0),
  },
  (t) => [index("shift_templates_business_idx").on(t.businessId)],
);

export const shifts = pgTable(
  "shifts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    // Business-local wall-clock time, no timezone: a shop runs in one place.
    startsAt: timestamp("starts_at", { mode: "string" }).notNull(),
    endsAt: timestamp("ends_at", { mode: "string" }).notNull(),
    role: text("role"),
    required: integer("required").notNull().default(1),
    sort: integer("sort").notNull().default(0),
  },
  (t) => [index("shifts_business_start_idx").on(t.businessId, t.startsAt)],
);

export const assignments = pgTable(
  "assignments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    shiftId: uuid("shift_id")
      .notNull()
      .references(() => shifts.id, { onDelete: "cascade" }),
    staffId: uuid("staff_id")
      .notNull()
      .references(() => staff.id, { onDelete: "cascade" }),
    createdBy: text("created_by").notNull().default("owner"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("assignments_shift_staff_uq").on(t.shiftId, t.staffId),
    index("assignments_staff_idx").on(t.staffId),
  ],
);

export const weeks = pgTable(
  "weeks",
  {
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    startDate: date("start_date", { mode: "string" }).notNull(),
    status: text("status", { enum: WEEK_STATUSES }).notNull().default("draft"),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    snapshot: jsonb("snapshot").$type<WeekSnapshot>(),
  },
  (t) => [primaryKey({ columns: [t.businessId, t.startDate] })],
);

export const swaps = pgTable(
  "swaps",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    fromAssignment: uuid("from_assignment")
      .notNull()
      .references(() => assignments.id, { onDelete: "cascade" }),
    toStaff: uuid("to_staff")
      .notNull()
      .references(() => staff.id, { onDelete: "cascade" }),
    status: text("status", { enum: SWAP_STATUSES }).notNull().default("asked"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  },
  (t) => [index("swaps_business_idx").on(t.businessId, t.status)],
);
