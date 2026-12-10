"use client";

import { useMemo, useState } from "react";
import { Dialog } from "@/components/dialog";
import { fuzzyScore, parseShiftCommand } from "@/lib/command";
import { dayShort, describeConflict, formatDate, formatRange, type RulesInput } from "@/lib/rules";
import type { BoardData, BoardShift } from "@/server/data";
import { dropState } from "./model";

export type PaletteAction = { id: string; title: string; hint?: string; run: () => void; disabled?: boolean };

type Option = { id: string; title: string; sub: string; tone: "ok" | "warn" | "no" | "plain"; run: (() => void) | null };

const EXAMPLES = ["assign Sunitha thu morning", "remove Ravi mon morning", "publish"];

/**
 * Cmd+K. Type a sentence, see exactly what it will do and which rule it would break,
 * press Enter. Built as a combobox so screen readers hear each option as you arrow through.
 */
export function Palette({
  open,
  onClose,
  data,
  input,
  weekShifts,
  actions,
  onAssign,
  onUnassign,
}: {
  open: boolean;
  onClose: () => void;
  data: BoardData;
  input: RulesInput;
  weekShifts: BoardShift[];
  actions: PaletteAction[];
  onAssign: (staffId: string, shiftId: string) => void;
  onUnassign: (staffId: string, shiftId: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);

  const options = useMemo<Option[]>(() => {
    const text = query.trim();
    const matchedActions = actions
      .map((a) => ({ a, score: text ? Math.max(fuzzyScore(text, a.title), ...a.title.toLowerCase().split(" ").map((w) => fuzzyScore(text, w) * 0.9)) : 0.1 }))
      .filter((x) => x.score > 0 && !x.a.disabled)
      .sort((x, y) => y.score - x.score)
      .map<Option>(({ a }) => ({ id: `action:${a.id}`, title: a.title, sub: a.hint ?? "", tone: "plain", run: a.run }));
    if (!text) return matchedActions;

    const people = data.staff.filter((s) => !s.removed);
    const commands = parseShiftCommand(text, people, weekShifts).map<Option>((c) => {
      const shift = weekShifts.find((s) => s.id === c.shift.id)!;
      const where = `${dayShort(shift.startsAt)} ${formatDate(shift.startsAt)} · ${shift.label} ${formatRange(shift)}`;
      const isOn = input.assignments.some((a) => a.shiftId === shift.id && a.staffId === c.staff.id);
      if (c.verb === "unassign") {
        return {
          id: `un:${c.staff.id}:${shift.id}`,
          title: `Take ${c.staff.name} off ${where}`,
          sub: isOn ? "Leaves the slot open" : `${c.staff.name} is not on this shift`,
          tone: isOn ? "ok" : "no",
          run: isOn ? () => onUnassign(c.staff.id, shift.id) : null,
        };
      }
      const drop = dropState(input, c.staff.id, shift, null);
      return {
        id: `as:${c.staff.id}:${shift.id}`,
        title: `Assign ${c.staff.name} → ${where}`,
        sub: drop.state === "no" ? drop.message : drop.state === "warn" ? `Allowed, but: ${describeConflict(drop.added[0]!, { ...input, assignments: [...input.assignments, { shiftId: shift.id, staffId: c.staff.id }] }).detail}` : "No conflicts",
        tone: drop.state === "self" ? "no" : drop.state,
        run: drop.state === "no" ? null : () => onAssign(c.staff.id, shift.id),
      };
    });
    return [...commands, ...matchedActions].slice(0, 8);
  }, [actions, data.staff, input, onAssign, onUnassign, query, weekShifts]);

  const active = options[Math.min(cursor, options.length - 1)];
  const close = () => {
    setQuery("");
    setCursor(0);
    onClose();
  };
  const choose = (option: Option | undefined) => {
    if (!option?.run) return;
    option.run();
    close();
  };

  return (
    <Dialog open={open} onClose={close} className="dialog palette" label="Command palette">
      <div className="flex items-center gap-2 border-b border-line px-3">
        <span className="kbd" aria-hidden="true">
          ⌘K
        </span>
        <input
          className="h-12 flex-1 bg-transparent text-[15px] outline-none placeholder:text-ink-2"
          placeholder="assign Sunitha thu morning"
          role="combobox"
          aria-expanded="true"
          aria-controls="palette-list"
          aria-activedescendant={active ? `opt-${active.id}` : undefined}
          aria-label="Type a command"
          autoComplete="off"
          spellCheck={false}
          autoFocus
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setCursor(0);
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setCursor((c) => Math.min(c + 1, options.length - 1));
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              setCursor((c) => Math.max(c - 1, 0));
            } else if (event.key === "Enter") {
              event.preventDefault();
              choose(active);
            }
          }}
        />
      </div>
      <ul id="palette-list" role="listbox" aria-label="Results" className="grid max-h-[46vh] gap-0.5 overflow-auto p-1.5">
        {options.map((option) => (
          <li
            key={option.id}
            id={`opt-${option.id}`}
            role="option"
            aria-selected={option === active}
            aria-disabled={option.run === null}
            className={`option grid cursor-pointer gap-0.5 rounded-md px-2.5 py-2 ${option.run === null ? "opacity-55" : ""}`}
            onMouseMove={() => setCursor(options.indexOf(option))}
            onClick={() => choose(option)}
          >
            <span className="text-[13.5px] font-semibold">{option.title}</span>
            {option.sub && (
              <span className={`option-sub text-xs ${option.tone === "warn" ? "text-warn" : option.tone === "no" ? "text-bad" : "text-ink-2"}`}>
                {option.tone === "warn" ? "⚠ " : option.tone === "no" ? "✕ " : ""}
                {option.sub}
              </span>
            )}
          </li>
        ))}
        {options.length === 0 && (
          <li className="px-2.5 py-3 text-[13px] text-ink-2" role="option" aria-selected="false" aria-disabled="true">
            Nothing matches “{query}”. Try a name, a day and a shift, like <span className="mono">anil fri evening</span>.
          </li>
        )}
      </ul>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line px-3 py-2 text-xs text-ink-2">
        <span>Try:</span>
        {EXAMPLES.map((example) => (
          <button key={example} type="button" className="mono underline decoration-dotted underline-offset-2" onClick={() => setQuery(example)}>
            {example}
          </button>
        ))}
        <span className="ml-auto hidden sm:inline">
          <span className="kbd">↑↓</span> <span className="kbd">Enter</span> <span className="kbd">Esc</span>
        </span>
      </p>
    </Dialog>
  );
}
