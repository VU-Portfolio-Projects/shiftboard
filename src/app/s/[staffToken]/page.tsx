import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { LogoMark } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { clock } from "@/server/clock";
import { addDays, crossesMidnight, dayName, dayShort, durationMinutes, formatDate, formatRange } from "@/lib/rules";
import { getStaffSchedule } from "@/server/schedule";
import { SwapForm } from "./swap-form";

type Params = { params: Promise<{ staffToken: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { staffToken } = await params;
  const schedule = await getStaffSchedule(staffToken, (await clock()).thisWeek);
  if (!schedule) return { title: "Schedule link not found", robots: { index: false } };
  return {
    title: `${schedule.me.name}'s shifts at ${schedule.business.name}`,
    description: `${schedule.me.name}'s published shifts at ${schedule.business.name}. Updated whenever the owner publishes.`,
    robots: { index: false },
  };
}

const SWAP_TEXT = { asked: "Swap asked", approved: "Swap approved", declined: "Swap declined" } as const;

async function Schedule({ params }: Params) {
  const { staffToken } = await params;
  const { today, thisWeek } = await clock();
  const schedule = await getStaffSchedule(staffToken, thisWeek);
  if (!schedule) notFound();
  const upcoming = schedule.weeks.flatMap((w) => w.shifts).find((s) => s.endsAt.slice(0, 10) >= today);

  return (
    <>
      <header className="grid gap-1">
        <p className="flex items-center gap-2 text-[13px] font-semibold text-ink-2">
          <LogoMark size={18} /> {schedule.business.name}
        </p>
        <h1 className="text-[28px] font-extrabold leading-tight tracking-tight">
          <span className="marked">{schedule.me.name}</span>, your shifts
        </h1>
        <p className="text-[13.5px] text-ink-2">
          {upcoming ? (
            <>
              Next: <b className="text-ink">{upcoming.startsAt.slice(0, 10) === today ? "today" : `${dayName(upcoming.startsAt)} ${formatDate(upcoming.startsAt)}`}</b>,{" "}
              <span className="mono">{formatRange(upcoming)}</span>
            </>
          ) : (
            "No upcoming shifts published yet."
          )}
        </p>
      </header>

      {schedule.weeks.length === 0 && (
        <section className="panel grid gap-1 p-4">
          <h2 className="text-[15px] font-bold">Nothing published yet</h2>
          <p className="text-[13.5px] text-ink-2">When the owner publishes a week, your shifts appear here. Keep this link: it stays the same.</p>
        </section>
      )}

      {schedule.weeks.map((week) => {
        const hours = week.shifts.reduce((sum, s) => sum + durationMinutes(s), 0) / 60;
        return (
          <section key={week.startDate} className="grid gap-2" aria-label={`Week of ${formatDate(week.startDate)}`}>
            <h2 className="flex items-baseline justify-between gap-2 border-b border-line-strong pb-1">
              <span className="text-[15px] font-bold">
                {week.startDate === thisWeek ? "This week" : week.startDate === addDays(thisWeek, 7) ? "Next week" : "Week"}{" "}
                <span className="mono font-medium text-ink-2">
                  {formatDate(week.startDate)} – {formatDate(addDays(week.startDate, 6))}
                </span>
              </span>
              <span className="mono text-xs text-ink-2">
                {week.shifts.length} {week.shifts.length === 1 ? "shift" : "shifts"} · {hours} h
              </span>
            </h2>
            {week.shifts.length === 0 ? (
              <p className="py-2 text-[13.5px] text-ink-2">You are off this week.</p>
            ) : (
              <ul className="grid gap-2">
                {week.shifts.map((shift) => {
                  const day = shift.startsAt.slice(0, 10);
                  const past = shift.endsAt.slice(0, 10) < today;
                  return (
                    <li key={shift.shiftId} className={`panel grid grid-cols-[3.4rem_minmax(0,1fr)] gap-3 p-3 ${past ? "opacity-55" : ""}`}>
                      <div className={`grid h-[3.4rem] place-content-center rounded-md text-center ${day === today ? "bg-mark text-mark-ink" : "bg-surface-2"}`}>
                        <span className="text-[11px] font-bold uppercase">{dayShort(day)}</span>
                        <span className="mono text-lg font-bold leading-none">{Number(day.slice(8))}</span>
                      </div>
                      <div className="grid gap-1.5">
                        <p className="flex flex-wrap items-baseline gap-x-2">
                          <b className="text-[15px]">{shift.label}</b>
                          <span className="mono text-[14px]">{formatRange(shift)}</span>
                          {crossesMidnight(shift) && <span className="badge">ends {dayShort(shift.endsAt)} morning</span>}
                        </p>
                        <p className="text-[13px] text-ink-2">{shift.with.length ? `With ${shift.with.join(", ")}` : "On your own"}</p>
                        {shift.swap && (
                          <p className={`text-[13px] font-semibold ${shift.swap.status === "approved" ? "text-ok" : shift.swap.status === "declined" ? "text-bad" : "text-warn"}`}>
                            {SWAP_TEXT[shift.swap.status]}: {shift.swap.toName}
                            {shift.swap.status === "asked" ? ". Waiting for the owner." : "."}
                          </p>
                        )}
                        {!past && shift.assignmentId && schedule.colleagues.length > 0 && shift.swap?.status !== "asked" && (
                          <SwapForm token={staffToken} assignmentId={shift.assignmentId} colleagues={schedule.colleagues} what={`${dayName(day)} ${shift.label.toLowerCase()}`} />
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        );
      })}
      <footer className="flex items-center justify-between border-t border-line pt-3 text-xs text-ink-2">
        <span>Only published weeks show here. This link is yours: do not share it.</span>
        <ThemeToggle />
      </footer>
    </>
  );
}

function ScheduleSkeleton() {
  return (
    <div className="grid gap-3" role="status" aria-label="Loading your shifts">
      <div className="skeleton h-5 w-40" />
      <div className="skeleton h-9 w-64" />
      <div className="skeleton h-20" />
      <div className="skeleton h-20" />
      <div className="skeleton h-20" />
    </div>
  );
}

export default function StaffSchedulePage({ params }: PageProps<"/s/[staffToken]">) {
  return (
    <main className="mx-auto grid w-full max-w-[520px] flex-1 content-start gap-5 px-4 py-6">
      <Suspense fallback={<ScheduleSkeleton />}>
        <Schedule params={params} />
      </Suspense>
    </main>
  );
}
