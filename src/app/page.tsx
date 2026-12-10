import { DemoButton } from "@/components/demo-button";
import { Logo } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-toggle";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const COVER = ["ok", "warn", "ok", "short", "ok", "ok"];
const ROWS: { label: string; time: string; cells: { name: string; kind?: "bad" | "open" | "lift" }[] }[] = [
  { label: "Morning", time: "7am–3pm", cells: [{ name: "Ravi" }, { name: "Anil" }, { name: "Ravi" }, { name: "Open", kind: "open" }, { name: "Sunitha" }, { name: "Farhan" }] },
  { label: "Evening", time: "3pm–11pm", cells: [{ name: "Lakshmi" }, { name: "Ravi", kind: "bad" }, { name: "Kiran", kind: "lift" }, { name: "Lakshmi" }, { name: "Meena" }, { name: "Sunitha" }] },
];

const POINTS = [
  ["Drag, don't type", "Pick a name up and drop it on a shift. Cells that work glow, cells that can't take that person grey out. Works with touch and with the keyboard alone."],
  ["Rules checked as you go", "Double bookings, too little rest between a close and an open, weekly hour limits and empty slots show the moment they happen, in plain words."],
  ["Undo anything, then publish", "Every move can be undone. When the week is right, publish: each staff member gets a private link with just their shifts, and can ask to swap."],
] as const;

const STEPS = [
  "Open the demo pharmacy: 8 staff, a full week, one gap.",
  "Drag Ravi to Tuesday evening. The rest-gap conflict appears.",
  "Press Ctrl/Cmd+Z. He is back and the conflict is gone.",
  "Press Ctrl/Cmd+K and type “assign Sunitha thu morning”. Gap filled.",
  "Publish, then open a staff link on your phone.",
];

export default function Home() {
  return (
    <div className="mx-auto flex w-full max-w-[1080px] flex-1 flex-col px-4 sm:px-6">
      <header className="flex items-center justify-between py-4">
        <Logo />
        <div className="flex items-center gap-1">
          <a className="btn btn-quiet" href="/signin">
            Owner sign in
          </a>
          <ThemeToggle />
        </div>
      </header>

      <main className="grid flex-1 content-start gap-12 pb-16 pt-6 sm:pt-12">
        <section className="grid items-center gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
          <div className="grid gap-5">
            <p className="mono text-xs font-medium uppercase tracking-widest text-ink-2">For pharmacies, clinics, restaurants and shops</p>
            <h1 className="text-[clamp(2.1rem,6vw,3.4rem)] font-extrabold leading-[1.02] tracking-tight">
              Weekly staff shifts you <span className="marked">drag</span>, not type.
            </h1>
            <p className="max-w-[46ch] text-[16px] text-ink-2">
              ShiftBoard replaces the paper roster and the WhatsApp group. Build next week in a few minutes, see every clash before your staff do, and send each person their own schedule link.
            </p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <DemoButton large />
              <span className="text-[13px] text-ink-2">No signup. You get your own copy of a seeded pharmacy.</span>
            </div>
          </div>

          <div className="panel overflow-hidden p-3" aria-hidden="true">
            <div className="mb-2 flex items-center justify-between text-xs">
              <b>Sri Balaji Pharmacy · week of 14 Dec</b>
              <span className="badge badge-draft">Draft</span>
            </div>
            <div className="grid grid-cols-[3.6rem_repeat(4,minmax(0,1fr))] gap-1 text-[11px] sm:grid-cols-[3.6rem_repeat(6,minmax(0,1fr))]">
              <span />
              {DAYS.map((d, i) => (
                <div key={d} className={`day-head !px-1 ${i > 3 ? "max-sm:hidden" : ""}`} data-today={i === 1}>
                  <span className="font-bold">{d}</span>
                  <div className="cover" data-level={COVER[i]} />
                </div>
              ))}
              {ROWS.map((row) => (
                <div key={row.label} className="contents">
                  <div className="grid content-center">
                    <b>{row.label}</b>
                    <span className="mono text-[9.5px] text-ink-2">{row.time}</span>
                  </div>
                  {row.cells.map((cell, i) => (
                    <div key={i} className={`cell !min-h-0 !p-1 ${i > 3 ? "max-sm:hidden" : ""}`}>
                      {cell.kind === "open" ? (
                        <div className="slot-open !px-1 !text-[10.5px]">Open</div>
                      ) : (
                        <div className={`chip chip-static !px-1 !text-[10.5px] ${cell.kind === "lift" ? "chip-lifted !w-auto" : ""}`} data-bad={cell.kind === "bad"}>
                          <span className="chip-name">{cell.name}</span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ))}
            </div>
            <div className="conflict mt-2 !text-[11.5px]">
              <b>Ravi, Tuesday</b>
              <span>3pm–11pm shift ends 8 hours before the Wednesday 7am–3pm shift. Your rest rule is 10 hours.</span>
            </div>
          </div>
        </section>

        <section className="grid gap-x-8 gap-y-6 border-t border-line pt-8 sm:grid-cols-3" aria-label="What it does">
          {POINTS.map(([title, body]) => (
            <div key={title} className="grid content-start gap-1.5">
              <h2 className="text-[15px] font-bold">{title}</h2>
              <p className="text-[13.5px] text-ink-2">{body}</p>
            </div>
          ))}
        </section>

        <section className="grid gap-6 rounded-xl bg-mark p-5 text-mark-ink sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:p-7">
          <div className="grid gap-3">
            <h2 className="text-xl font-extrabold tracking-tight">Try it in 60 seconds</h2>
            <ol className="grid gap-1.5 text-[14px]">
              {STEPS.map((step, i) => (
                <li key={step} className="flex gap-2.5">
                  <span className="mono mt-px font-bold">{i + 1}</span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
          </div>
          <DemoButton large label="Open the demo" variant="graphite" />
        </section>
      </main>

      <footer className="flex flex-wrap justify-between gap-2 border-t border-line py-4 text-xs text-ink-2">
        <span>ShiftBoard is a portfolio project. Names and shifts are sample data.</span>
        <span>Next.js, Server Actions, dnd-kit, Drizzle on Neon Postgres, hosted on Vercel.</span>
      </footer>
    </div>
  );
}
