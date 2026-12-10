import { ImageResponse } from "next/og";
import { clock } from "@/server/clock";
import { DAY_SHORT, addDays, formatDate, formatRange, weekDays } from "@/lib/rules";
import { getStaffSchedule } from "@/server/schedule";

export const alt = "A published week of shifts on ShiftBoard";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const INK = "#1f2a44";
const MARK = "#ffd23f";

/** The published week as a picture, so a link pasted into WhatsApp shows the shifts themselves. */
export default async function Image({ params }: { params: Promise<{ staffToken: string }> }) {
  const { staffToken } = await params;
  const { thisWeek } = await clock();
  const schedule = await getStaffSchedule(staffToken, thisWeek);
  const week = schedule?.weeks.find((w) => w.shifts.length > 0) ?? schedule?.weeks[0];
  const weekStart = week?.startDate ?? thisWeek;
  const days = weekDays(weekStart);

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: INK, color: "#fff", padding: 56, fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 28, color: "#a6b0c8" }}>
          <span>{schedule?.business.name ?? "ShiftBoard"}</span>
          <span>ShiftBoard</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", marginTop: 26, fontSize: 72, fontWeight: 800, letterSpacing: -2 }}>
          <span style={{ background: MARK, color: INK, padding: "0 18px", borderRadius: 8 }}>{schedule?.me.name ?? "Staff"}</span>
          <span style={{ marginLeft: 20 }}>{schedule ? "’s shifts" : "schedule"}</span>
        </div>
        <div style={{ display: "flex", marginTop: 10, fontSize: 30, color: "#a6b0c8" }}>
          {week ? `Week of ${formatDate(weekStart)} to ${formatDate(addDays(weekStart, 6))}` : "No week published yet"}
        </div>
        <div style={{ display: "flex", marginTop: "auto", gap: 12 }}>
          {days.map((day, i) => {
            const mine = week?.shifts.filter((s) => s.startsAt.slice(0, 10) === day) ?? [];
            const on = mine.length > 0;
            return (
              <div key={day} style={{ display: "flex", flexDirection: "column", flex: 1, height: 220, borderRadius: 12, padding: 14, background: on ? "#e9edf7" : "#2b385a", color: on ? INK : "#8490ad" }}>
                <div style={{ display: "flex", fontSize: 26, fontWeight: 700 }}>{DAY_SHORT[i]}</div>
                <div style={{ display: "flex", fontSize: 22 }}>{Number(day.slice(8))}</div>
                <div style={{ display: "flex", flexDirection: "column", marginTop: "auto", gap: 4 }}>
                  {on ? (
                    mine.map((s) => (
                      <div key={s.shiftId} style={{ display: "flex", flexDirection: "column" }}>
                        <span style={{ fontSize: 22, fontWeight: 700 }}>{s.label}</span>
                        <span style={{ fontSize: 19 }}>{formatRange(s).replace("–", " to ")}</span>
                      </div>
                    ))
                  ) : (
                    <span style={{ fontSize: 22 }}>Off</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    ),
    size,
  );
}
