# ShiftBoard

A week board for small shop owners: drag staff onto shifts, see double bookings and short rest as they happen, undo anything, then publish a personal schedule link to each person.

**Live demo:** moving to Vercel; the link is added here after the first production deploy.

Press **Try the demo**. No signup: one click signs you in as the demo owner and gives you a private copy of a seeded pharmacy (Sri Balaji Pharmacy, 8 staff). If you prefer typing, the same account is `owner@sribalaji.example` / `shiftboard-demo`. Demo copies are deleted nightly.

## 60-second demo

1. Open the demo pharmacy: 8 staff, a full week with one gap (Thursday morning).
2. Drag **Ravi** from the staff list onto **Tuesday evening**. The rest-gap conflict appears: his 3pm–11pm shift ends 8 hours before Wednesday's 7am, and the rest rule is 10.
3. Press **Ctrl/Cmd+Z**. He is back and the conflict is gone.
4. Press **Ctrl/Cmd+K** and type `assign Sunitha thu morning`. Enter. Gap filled, checks all clear.
5. Press **Publish**, then open a staff link on a phone. No login.

![Dragging Ravi onto Tuesday evening: valid cells glow, cells he is already on grey out, and a hint names the rule the drop would break](docs/board-dragging.png)

| Conflict listed, dark theme | Cmd+K | Staff link and phone editor |
|---|---|---|
| ![The rest-gap conflict in the checks list](docs/board-conflict-dark.png) | ![The command palette previewing an assignment](docs/palette.png) | ![A staff member's schedule on a phone](docs/staff-link-phone.png) ![The day agenda's bottom sheet](docs/agenda-sheet-phone.png) |

Worth trying after that: do step 2 with the keyboard only (Tab to Ravi, Space, arrow keys, Space); drag the bottom edge of a shift to change its hours; narrow the window below 700px; open a shift, copy its URL and load it in a new tab.

## The problem

Pharmacies, restaurants, clinics and shops in Nellore plan shifts on paper or in a WhatsApp group. Swaps happen in chat, so owners miss double bookings, a closing shift followed by an opening one, and days with nobody on the counter. Spreadsheets are painful on a phone and know nothing about rules.

ShiftBoard is the roster as a thing you move with your hands. The owner builds next week in a few minutes from a copy of this week, sees every clash before staff do, and publishes. Each staff member gets a link with just their shifts and can ask to swap without calling anyone.

## Key decisions and why

**One rules module, used on both sides.** [`src/lib/rules.ts`](src/lib/rules.ts) is pure and Zod-typed: overlap, rest gap, weekly hours, unfilled shifts, overnight shifts. The board imports it for live checks while you drag; the Server Actions import the same functions and run them on fresh rows inside a transaction before writing. Its unit tests were written first ([`rules.test.ts`](src/lib/rules.test.ts)). The usual failure in this kind of app is the client and server disagreeing about what is allowed. Here they cannot.

**Hard rules and soft rules are different things.** A person on two shifts at once, a duplicate, or the wrong role cannot be saved: those cells grey out and the server refuses them. A short rest gap or too many hours is the owner's call: the drop is allowed, the cell glows amber, and the conflict is listed. Publishing with conflicts asks first and lists each one.

**Every change is a small batch of ops.** Drag, resize, palette command, undo and redo all become `assign` / `unassign` / `setTimes` ops sent to one Server Action ([`src/actions/assign.ts`](src/actions/assign.ts)). `useOptimistic` applies the same ops through the same `applyOps` reducer, so the board moves at once. If the action fails or the network drops, React discards the optimistic state and a toast says what happened.

**Undo is a stack of reversible commands, not snapshots.** Each command stores its forward ops and its inverse ([`use-board.ts`](src/components/board/use-board.ts)). Undo sends the inverse through the same action, so it is checked by the same rules and works across a page of other edits.

**No silent overwrite between tabs.** Ops carry what the client believed (`unassign` must find the assignment; `setTimes` states the times it expected). If another tab changed it first, the server rejects the op as stale and the board refreshes. Tabs in the same browser tell each other over `BroadcastChannel`; other devices catch up on focus and every 20 seconds.

**Staff see a frozen snapshot.** Publishing stores what each person will see. Later draft edits flip the week to "Draft · edited since publishing" and staff links keep showing the published version until the owner publishes again. The staff page is cached with `"use cache"` and a per-business tag; publish, swap approval and staff removal call `revalidateTag`.

**Times are wall-clock, with no timezone.** A shop runs in one place. Shifts are stored as `timestamp` without zone and handled as `YYYY-MM-DDTHH:mm` strings, so an overnight shift is simply one that ends on the next date and nothing shifts by an hour when a server is in another region.

**Each visitor gets their own business.** The seeded pharmacy is a template row set. Signing in as the demo owner clones it, shifts its dates so the published week is this week and the draft week is next week, and ties the session to that copy. A Vercel schedule deletes copies after 36 hours.

**Neon Postgres with Drizzle, hosted on Vercel.** One small `pg` pool per server instance ([`src/server/db.ts`](src/server/db.ts)), handed to `attachDatabasePool` so Vercel Fluid Compute closes idle connections. Migrations live in [`drizzle/`](drizzle) and are applied with `drizzle-kit migrate` before a deploy, never from the build. The seed is a generated, idempotent migration ([`scripts/gen-seed-sql.ts`](scripts/gen-seed-sql.ts)), and [`seed-data.test.ts`](db/seed-data.test.ts) proves the demo path against the real rules: exactly one gap, Ravi on Tuesday evening breaks rest and nothing else, Sunitha fills Thursday cleanly.

## Architecture

| Route | What it is |
|---|---|
| `/` | Landing page. Static. |
| `/signin` | Owner sign-in (Auth.js credentials) with the one-click demo button. |
| `/b/[biz]/week/[date]` | The board. A Server Component loads the week; the client island runs dnd-kit. |
| `/b/[biz]/week/[date]/shift/[id]` | Shift editor as a full page (direct link or refresh). |
| `@modal/(.)shift/[id]` | The same editor intercepted into a modal when opened from the board. |
| `/s/[staffToken]` | Public staff schedule. Cached by tag. No login. |
| `/s/[staffToken]/opengraph-image` | The published week drawn as an image for WhatsApp previews. |
| `src/proxy.ts` | Guards `/b/*`: no session goes to sign-in, another business goes to your own. |
| `/api/clear-old-demos` | Private function run by a Vercel schedule at 02:00 India time (`vercel.json`); deletes old demo copies. Only Vercel's scheduler can invoke it. |

```
 drag / resize / Cmd+K / undo
            │  ops: assign, unassign, setTimes
            ▼
   useOptimistic ── applyOps (rules.ts) ──► board updates at once
            │
            ▼
   Server Action applyBoardOps
     1. Zod-validate input, check owner session
     2. BEGIN; lock the business row
     3. load the week ±1 day from Postgres
     4. applyOps (the same rules.ts) on fresh rows  ── fails ──► rollback + message
     5. write, mark week as edited; COMMIT
     6. refresh() re-renders the board from the database
            │
   Publish ─┴─► freeze snapshot in weeks.snapshot ─► revalidateTag("schedule:<biz>")
                                                          │
                              /s/[staffToken]  ("use cache", tagged) ◄──┘
```

Data model (Drizzle, [`db/schema.ts`](db/schema.ts)): `businesses`, `staff` (role, weekly limit, link token), `shift_templates`, `shifts` (start, end, role, required headcount), `assignments`, `weeks` (draft or published, snapshot), `swaps` (asked, approved, declined).

Stack: Next.js 16 (App Router, Cache Components), React 19, TypeScript strict with `noUncheckedIndexedAccess`, Tailwind 4 with the app's own tokens, dnd-kit, Auth.js, Zod, Drizzle on Neon Postgres, Vercel (Fluid Compute, Schedules), Vitest, Playwright.

## UX details worth noticing

- The chip you pick up lifts and tilts. Cells that can take that person glow; cells that cannot grey out with a hatch. A hint bar under the board says, in a sentence, what dropping here would break.
- Keyboard drag is a first-class path: Space picks up, each arrow key jumps to the next shift in that direction (not a few pixels), Space drops, Escape cancels. Every step is announced to screen readers, including the rule a drop would break. After a keyboard drop, focus follows the chip.
- A stray second Space right after pick-up drops nothing: the keyboard only targets a cell you have moved onto.
- Shift edges are sliders: drag them, or focus and use arrow keys, in 30-minute steps. A shift whose hours differ from the row's usual hours is highlighted.
- The coverage strip is not colour-only: solid for covered, dashes for a broken rule, dots for short-staffed, plus a filled/required count.
- Undo is in three places: Ctrl/Cmd+Z, the toolbar, and the toast that follows every move.
- Cmd+K previews before it acts: each result shows the exact shift and whether it breaks a rule. It forgives typos (`sunita thurs am`).
- Below 700px the grid becomes a day agenda. Tapping a shift opens a bottom sheet where each person is a 52px switch, and people who would break a rule say so before you tap.
- Rest gaps are checked across the week boundary: Sunday's close against Monday's open.
- Light and dark are both designed. Yellow is only ever a mark; red is only ever a problem. Reduced motion removes the tilt and all transitions.

## What I'd build next

- Auto-fill: suggest a person for each open slot that keeps every rule.
- An hours report per person for payroll.
- Availability that staff set from their own link, shown as greyed cells while dragging.
- Real owner accounts and more than one business per owner. Today sign-in is demo-only by design.
- Server-sent events instead of polling for other devices.

## Run locally

Needs Node 24, pnpm and Docker (or any Postgres 17).

```bash
pnpm install
docker run -d --name shiftboard-pg -e POSTGRES_PASSWORD=local -e POSTGRES_DB=shiftboard -p 127.0.0.1:5442:5432 postgres:17
# .env.development.local and .env.production.local (both git-ignored):
#   DATABASE_URL=postgres://postgres:local@127.0.0.1:5442/shiftboard
# plus AUTH_SECRET (32 random bytes) in .env.local, or pulled with `vercel env pull .env.local`
node --env-file=.env.development.local node_modules/drizzle-kit/bin.cjs migrate   # schema + seeded pharmacy
pnpm dev
```

```bash
pnpm check        # lint, typecheck, unit tests, Playwright
pnpm test         # unit tests only (rules, command parser, seed)
pnpm build && pnpm test:e2e   # Playwright against `next start` on port 3742 (local database)
E2E_BASE_URL=<production URL> pnpm test:e2e   # same tests against the live site
```

Deploy (the GitHub repo is not connected to Vercel, so pushes do not deploy): pass the checks above against a local production build, apply migrations to Neon with `DATABASE_URL` from `vercel env pull` (`pnpm db:migrate`), then `vercel deploy --prod`. `AUTH_SECRET` is set in the Vercel project; Auth.js trusts the host on Vercel, so no `AUTH_URL` is needed.

The production build uses webpack (`next build --webpack`) and Tailwind runs through PostCSS (`postcss.config.mjs`), so dev (Turbopack) and the build share one CSS pipeline. `e2e/styles.spec.ts` fails if a build ships unstyled.

Names, staff and shifts in the demo are sample data.
