"use client";

import { useDroppable } from "@dnd-kit/core";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { addStaff, removeStaff } from "@/actions/staff";
import { Dialog } from "@/components/dialog";
import type { BoardData, BoardStaff } from "@/server/data";
import { RailChip } from "./cells";
import type { BoardApi } from "./use-board";

export function staffLink(token: string) {
  return `/s/${token}`;
}

export async function copyLink(token: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(new URL(staffLink(token), window.location.origin).toString());
    return true;
  } catch {
    return false;
  }
}

function AddStaff({ data, api }: { data: BoardData; api: BoardApi }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const roles = [...new Set(data.staff.map((s) => s.role))].sort();

  if (!open) {
    return (
      <button type="button" className="btn btn-quiet w-full justify-start text-ink-2" onClick={() => setOpen(true)}>
        + Add staff
      </button>
    );
  }
  return (
    <form
      className="grid gap-2 rounded-md bg-surface-2 p-2"
      action={(form) => {
        start(async () => {
          const result = await addStaff({
            biz: data.business.slug,
            name: String(form.get("name") ?? ""),
            role: String(form.get("role") ?? ""),
            maxHours: String(form.get("maxHours") ?? "") as unknown as number,
          });
          if (result.ok) {
            setOpen(false);
            setError(null);
            api.toast(`Added ${String(form.get("name")).trim()}. Drag them onto a shift.`);
            api.announceChange();
          } else setError(result.error);
        });
      }}
    >
      <label className="field">
        Name
        <input name="name" className="input" required maxLength={60} autoFocus autoComplete="off" />
      </label>
      <div className="grid grid-cols-[1fr_5rem] gap-2">
        <label className="field">
          Role
          <input name="role" className="input" required maxLength={40} list="staff-roles" defaultValue={roles[0] ?? ""} />
          <datalist id="staff-roles">
            {roles.map((r) => (
              <option key={r} value={r} />
            ))}
          </datalist>
        </label>
        <label className="field">
          Max h/wk
          <input name="maxHours" className="input mono" type="number" min={1} max={100} defaultValue={40} required />
        </label>
      </div>
      {error && (
        <p role="alert" className="text-xs font-semibold text-bad">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" className="btn btn-ink flex-1" disabled={pending}>
          {pending ? "Adding…" : "Add"}
        </button>
        <button type="button" className="btn" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </form>
  );
}

export function Rail({
  data,
  api,
  minutes,
  dropActive,
  focusStaffId,
  setFocusStaffId,
}: {
  data: BoardData;
  api: BoardApi;
  minutes: Map<string, number>;
  dropActive: boolean;
  focusStaffId: string | null;
  setFocusStaffId: (id: string | null) => void;
}) {
  const router = useRouter();
  const { setNodeRef, isOver } = useDroppable({ id: "rail", disabled: !dropActive });
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [removing, setRemoving] = useState<BoardStaff | null>(null);
  const [pending, start] = useTransition();
  const people = data.staff.filter((s) => !s.removed);

  return (
    <section ref={setNodeRef} className="panel rail self-start" data-drop={dropActive ? "ok" : undefined} data-over={isOver} aria-label="Staff">
      <h2 className="panel-title">
        <span>Staff · {people.length}</span>
        <span className="mono normal-case tracking-normal">{dropActive ? "drop here to unassign" : "hours / limit"}</span>
      </h2>
      {people.length === 0 ? (
        <p className="p-3 text-[13px] text-ink-2">No staff yet. Add the first person below, then drag them onto a shift.</p>
      ) : (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-x-3 gap-y-1.5 p-2 xl:grid-cols-1">
          {people.map((person) => {
            const worked = (minutes.get(person.id) ?? 0) / 60;
            const over = worked > person.maxHours;
            return (
              <li key={person.id} className="grid gap-1">
                <div className="flex items-center gap-1.5">
                  <RailChip person={person} focused={focusStaffId === person.id} onToggleFocus={() => setFocusStaffId(focusStaffId === person.id ? null : person.id)} />
                  <span className={`mono w-[3.4rem] text-right text-[11px] ${over ? "font-bold text-bad" : "text-ink-2"}`} aria-label={`${worked} of ${person.maxHours} hours`}>
                    {worked}/{person.maxHours}
                  </span>
                  <button
                    type="button"
                    className="btn btn-quiet btn-icon !min-h-[26px] !w-[22px]"
                    aria-expanded={menuFor === person.id}
                    aria-label={`More for ${person.name}`}
                    onClick={() => setMenuFor(menuFor === person.id ? null : person.id)}
                  >
                    ⋯
                  </button>
                </div>
                <div className="flex items-center gap-2" aria-hidden="true">
                  <div className="meter flex-1" data-over={over}>
                    <i style={{ width: `${Math.min(100, (worked / person.maxHours) * 100)}%` }} />
                  </div>
                  <span className="text-[10px] font-medium uppercase tracking-wide text-ink-2">{person.role}</span>
                </div>
                {menuFor === person.id && (
                  <div className="flex flex-wrap gap-1 pb-1 pt-0.5">
                    <a className="btn !min-h-[26px] text-xs" href={staffLink(person.linkToken)} target="_blank" rel="noreferrer">
                      Open link
                    </a>
                    <button
                      type="button"
                      className="btn !min-h-[26px] text-xs"
                      onClick={async () => api.toast((await copyLink(person.linkToken)) ? `Copied ${person.name}'s link.` : "Could not copy. Open the link and copy it from the address bar.")}
                    >
                      Copy link
                    </button>
                    <button type="button" className="btn !min-h-[26px] text-xs" aria-pressed={focusStaffId === person.id} onClick={() => setFocusStaffId(focusStaffId === person.id ? null : person.id)}>
                      Highlight
                    </button>
                    <button type="button" className="btn btn-bad !min-h-[26px] text-xs" onClick={() => setRemoving(person)}>
                      Remove…
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <div className="border-t border-line p-2">
        <AddStaff data={data} api={api} />
      </div>

      <Dialog open={removing !== null} onClose={() => setRemoving(null)} labelledBy="remove-title">
        {removing && (
          <div className="grid gap-3 p-4">
            <h2 id="remove-title" className="text-base font-bold">
              Remove {removing.name} from staff?
            </h2>
            <p className="text-[13px] text-ink-2">
              Every shift of theirs that has not started yet becomes <b className="text-bad">Open</b>, in this week and later ones. Past weeks keep the name. Their schedule link stops working.
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" className="btn" onClick={() => setRemoving(null)}>
                Keep {removing.name}
              </button>
              <button
                type="button"
                className="btn btn-ink"
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    const person = removing;
                    const result = await removeStaff({ biz: data.business.slug, staffId: person.id });
                    setRemoving(null);
                    setMenuFor(null);
                    if (result.ok) {
                      api.toast(`Removed ${person.name}. ${result.opened === 0 ? "They had no upcoming shifts." : `${result.opened} ${result.opened === 1 ? "shift is" : "shifts are"} now open.`}`);
                      api.announceChange();
                      router.refresh();
                    } else api.toast(result.error, { tone: "error" });
                  })
                }
              >
                {pending ? "Removing…" : "Remove"}
              </button>
            </div>
          </div>
        )}
      </Dialog>
    </section>
  );
}
