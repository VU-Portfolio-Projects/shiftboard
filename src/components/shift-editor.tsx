"use client";

import { useRouter } from "next/navigation";
import { createContext, use, useEffect, useId, useRef, useState, useTransition } from "react";
import { deleteShift, saveShift } from "@/actions/shift";
import { crossesMidnight, dayName, formatDate, formatRange, shiftTimes } from "@/lib/rules";

/** The modal passes the id its aria-labelledby points at; a full page just uses its own. */
const TitleId = createContext<string | undefined>(undefined);

export type EditableShift = { id: string; label: string; role: string | null; required: number; startsAt: string; endsAt: string };

/**
 * The shift form. Rendered inside a modal when opened from the board (intercepted route)
 * and as a full page when the URL is opened directly, so a shift link can be shared.
 */
export function ShiftEditor({
  biz,
  boardHref,
  shift,
  people,
  roles,
  mode,
}: {
  biz: string;
  boardHref: string;
  shift: EditableShift;
  people: { id: string; name: string; role: string }[];
  roles: string[];
  mode: "modal" | "page";
}) {
  const router = useRouter();
  const titleId = use(TitleId);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [times, setTimes] = useState({ start: shift.startsAt.slice(11), end: shift.endsAt.slice(11) });
  const day = shift.startsAt.slice(0, 10);
  const preview = shiftTimes(day, times.start || "00:00", times.end || "00:00");
  const leave = () => (mode === "modal" ? router.back() : router.push(boardHref));

  return (
    <form
      className="grid gap-4 p-4"
      action={(form) =>
        start(async () => {
          setError(null);
          try {
            const result = await saveShift({
              biz,
              shiftId: shift.id,
              label: String(form.get("label") ?? ""),
              role: String(form.get("role") ?? ""),
              required: String(form.get("required") ?? "") as unknown as number,
              start: String(form.get("start") ?? ""),
              end: String(form.get("end") ?? ""),
            });
            if (result.ok) leave();
            else setError(result.error);
          } catch {
            setError("The server could not be reached. Nothing was saved.");
          }
        })
      }
    >
      <div className="grid gap-0.5">
        <h1 id={titleId} className="text-lg font-bold tracking-tight">
          {dayName(shift.startsAt)} {shift.label.toLowerCase()} shift
        </h1>
        <p className="mono text-[13px] text-ink-2">
          {formatDate(shift.startsAt)} · {formatRange(preview)}
          {crossesMidnight(preview) ? ` · ends ${dayName(preview.endsAt)}` : ""}
        </p>
      </div>

      <label className="field">
        Name
        <input className="input" name="label" defaultValue={shift.label} maxLength={40} required />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="field">
          Starts
          <input className="input mono" name="start" type="time" step={1800} value={times.start} onChange={(e) => setTimes((t) => ({ ...t, start: e.target.value }))} required />
        </label>
        <label className="field">
          Ends
          <input className="input mono" name="end" type="time" step={1800} value={times.end} onChange={(e) => setTimes((t) => ({ ...t, end: e.target.value }))} required />
        </label>
      </div>
      {times.end <= times.start && <p className="-mt-2 text-xs text-ink-2">Ends the next morning: this is an overnight shift.</p>}
      <div className="grid grid-cols-2 gap-3">
        <label className="field">
          People needed
          <input className="input mono" name="required" type="number" min={1} max={12} defaultValue={shift.required} required />
        </label>
        <label className="field">
          Who can work it
          <select className="input" name="role" defaultValue={shift.role ?? ""}>
            <option value="">Anyone</option>
            {roles.map((r) => (
              <option key={r} value={r}>
                {r} only
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="grid gap-1.5">
        <span className="text-xs font-semibold text-ink-2">
          On this shift · {people.length}/{shift.required}
        </span>
        {people.length === 0 ? (
          <p className="text-[13px] text-ink-2">Nobody yet. Drag a name onto it from the board.</p>
        ) : (
          <ul className="flex flex-wrap gap-1.5">
            {people.map((p) => (
              <li key={p.id} className="chip chip-static !pr-2">
                {p.name} <span className="text-[10.5px] font-medium opacity-60">{p.role}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {error && (
        <p role="alert" className="text-[13px] font-semibold text-bad">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
        {confirmDelete ? (
          <>
            <span className="text-[13px] font-semibold">Delete this shift{people.length ? ` and take ${people.length} off it` : ""}?</span>
            <button
              type="button"
              className="btn btn-bad"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const result = await deleteShift({ biz, shiftId: shift.id });
                  if (result.ok) leave();
                  else setError(result.error);
                })
              }
            >
              Yes, delete
            </button>
            <button type="button" className="btn" onClick={() => setConfirmDelete(false)}>
              Keep it
            </button>
          </>
        ) : (
          <>
            <button type="button" className="btn btn-quiet text-bad" onClick={() => setConfirmDelete(true)}>
              Delete shift
            </button>
            <button type="button" className="btn ml-auto" onClick={leave}>
              Cancel
            </button>
            <button type="submit" className="btn btn-ink" disabled={pending}>
              {pending ? "Saving…" : "Save"}
            </button>
          </>
        )}
      </div>
    </form>
  );
}

/** The modal shell for the intercepted route. Closing it goes back to the board URL. */
export function RouteModal({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  // Next.js keeps a route you navigate away from mounted but hidden, and runs effect cleanups.
  // A hidden <dialog> that is still modal would leave the board inert, so close it on the way
  // out and open it again if this same route is shown again.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!el.open) el.showModal();
    return () => {
      if (el.open) el.close();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-labelledby={titleId}
      // Escape (or Android back) fires cancel. Navigation closes it without an event we act on.
      onCancel={() => router.back()}
      onClick={(event) => {
        if (event.target === ref.current) router.back();
      }}
    >
      <TitleId value={titleId}>{children}</TitleId>
    </dialog>
  );
}
