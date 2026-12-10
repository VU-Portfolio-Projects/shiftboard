"use client";

import { useState, useTransition } from "react";
import { publishWeek } from "@/actions/week";
import { Dialog } from "@/components/dialog";
import { describeConflict, formatDate, type Conflict, type RulesInput } from "@/lib/rules";
import type { BoardData } from "@/server/data";
import { copyLink, staffLink } from "./rail";
import type { BoardApi } from "./use-board";

export function StaffLinks({ data, api }: { data: BoardData; api: BoardApi }) {
  const people = data.staff.filter((s) => !s.removed);
  return (
    <ul className="grid gap-1" data-testid="staff-links">
      {people.map((person) => (
        <li key={person.id} className="flex items-center gap-2 rounded-md bg-surface-2 px-2 py-1.5">
          <span className="flex-1 truncate text-[13px] font-semibold">{person.name}</span>
          <a className="btn !min-h-[28px] text-xs" href={staffLink(person.linkToken)} target="_blank" rel="noreferrer" aria-label={`Open ${person.name}'s schedule`}>
            Open
          </a>
          <button
            type="button"
            className="btn !min-h-[28px] text-xs"
            aria-label={`Copy ${person.name}'s link`}
            onClick={async () => api.toast((await copyLink(person.linkToken)) ? `Copied ${person.name}'s link.` : "Could not copy. Open the link instead.")}
          >
            Copy
          </button>
        </li>
      ))}
    </ul>
  );
}

/**
 * Publishing asks first. With conflicts it lists each one and makes the owner choose
 * "Publish anyway"; the server runs the same check and refuses unless that choice was made.
 */
export function PublishDialog({
  open,
  onClose,
  data,
  input,
  conflicts,
  api,
}: {
  open: boolean;
  onClose: () => void;
  data: BoardData;
  input: RulesInput;
  conflicts: Conflict[];
  api: BoardApi;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [serverConflicts, setServerConflicts] = useState<{ title: string; detail: string }[] | null>(null);
  const listed = serverConflicts ?? conflicts.map((c) => describeConflict(c, input));
  const week = `week of ${formatDate(data.weekStart)}`;

  const close = () => {
    setDone(false);
    setError(null);
    setServerConflicts(null);
    onClose();
  };
  const publish = () =>
    start(async () => {
      setError(null);
      let result;
      try {
        result = await publishWeek({ biz: data.business.slug, weekStart: data.weekStart, confirmed: listed.length > 0 });
      } catch {
        setError("The server could not be reached. Nothing was published.");
        return;
      }
      if (result.ok) {
        setDone(true);
        api.announceChange();
      } else if (result.conflicts) setServerConflicts(result.conflicts);
      else setError(result.error);
    });

  return (
    <Dialog open={open} onClose={close} labelledBy="publish-title">
      {done ? (
        <div className="grid gap-3 p-4" data-testid="published">
          <h2 id="publish-title" className="text-base font-bold">
            <span className="marked">Published.</span> Staff links now show the {week}.
          </h2>
          <p className="text-[13px] text-ink-2">Each person has a private link with only their shifts. No login. Open one, or copy it into WhatsApp.</p>
          <StaffLinks data={data} api={api} />
          <div className="flex justify-end">
            <button type="button" className="btn btn-ink" onClick={close}>
              Done
            </button>
          </div>
        </div>
      ) : (
        <div className="grid gap-3 p-4">
          <h2 id="publish-title" className="text-base font-bold">
            {listed.length === 0 ? `Publish the ${week}?` : `Publish with ${listed.length} ${listed.length === 1 ? "conflict" : "conflicts"}?`}
          </h2>
          {listed.length === 0 ? (
            <p className="text-[13px] text-ink-2">Every check passes. Staff links update as soon as you publish.</p>
          ) : (
            <>
              <p className="text-[13px] text-ink-2">Staff will see the week exactly as it is now, including these:</p>
              <ul className="grid max-h-[40vh] gap-1.5 overflow-auto" data-testid="publish-conflicts">
                {listed.map((c, i) => (
                  <li key={i} className="conflict">
                    <b>{c.title}</b>
                    <span>{c.detail}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          {error && (
            <p role="alert" className="text-[13px] font-semibold text-bad">
              {error}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className="btn" onClick={close}>
              {listed.length === 0 ? "Not yet" : "Go back and fix"}
            </button>
            <button type="button" className={listed.length === 0 ? "btn btn-mark" : "btn btn-ink"} disabled={pending} onClick={publish}>
              {pending ? "Publishing…" : listed.length === 0 ? "Publish" : "Publish anyway"}
            </button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
