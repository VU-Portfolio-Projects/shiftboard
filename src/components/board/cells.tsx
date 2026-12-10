"use client";

import { useDraggable, useDroppable } from "@dnd-kit/core";
import Link from "next/link";
import { useRef, useState } from "react";
import { dateOf, dayName, durationMinutes, formatRange, fromMinutes, MAX_SHIFT_MINUTES, MIN_SHIFT_MINUTES, STEP_MINUTES, toMinutes, formatClock } from "@/lib/rules";
import type { BoardShift, BoardStaff } from "@/server/data";
import { shiftName, type DropState } from "./model";

export const chipDomId = (shiftId: string, staffId: string) => `chip-${shiftId}-${staffId}`;
const PX_PER_STEP = 12;

/** New times after dragging an edge by a number of half-hour steps, or null if that is not a valid shift. */
export function resized(shift: BoardShift, edge: "start" | "end", steps: number): { startsAt: string; endsAt: string } | null {
  const startsAt = edge === "start" ? fromMinutes(toMinutes(shift.startsAt) + steps * STEP_MINUTES) : shift.startsAt;
  const endsAt = edge === "end" ? fromMinutes(toMinutes(shift.endsAt) + steps * STEP_MINUTES) : shift.endsAt;
  const length = durationMinutes({ startsAt, endsAt });
  if (length < MIN_SHIFT_MINUTES || length > MAX_SHIFT_MINUTES) return null;
  if (dateOf(startsAt) !== dateOf(shift.startsAt)) return null;
  return { startsAt, endsAt };
}

function clampSteps(shift: BoardShift, edge: "start" | "end", steps: number): number {
  let s = steps;
  while (s !== 0 && !resized(shift, edge, s)) s += s > 0 ? -1 : 1;
  return s;
}

function Edge({
  shift,
  edge,
  onDraft,
  onCommit,
}: {
  shift: BoardShift;
  edge: "start" | "end";
  onDraft: (steps: number) => void;
  onCommit: (steps: number) => void;
}) {
  const startY = useRef<number | null>(null);
  const [active, setActive] = useState(false);
  const stepsAt = (clientY: number) => clampSteps(shift, edge, Math.round((clientY - (startY.current ?? clientY)) / PX_PER_STEP));
  const value = edge === "start" ? shift.startsAt : shift.endsAt;

  return (
    <button
      type="button"
      role="slider"
      className={`edge edge-${edge}`}
      data-active={active}
      aria-label={`${edge === "start" ? "Start" : "End"} time of ${shiftName(shift)}`}
      aria-orientation="vertical"
      aria-valuemin={0}
      aria-valuemax={48}
      aria-valuenow={(toMinutes(value) - toMinutes(dateOf(shift.startsAt))) / STEP_MINUTES}
      aria-valuetext={formatClock(value)}
      title="Drag to change the time. Arrow keys move it by 30 minutes."
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        startY.current = event.clientY;
        setActive(true);
      }}
      onPointerMove={(event) => {
        if (startY.current !== null) onDraft(stepsAt(event.clientY));
      }}
      onPointerUp={(event) => {
        if (startY.current === null) return;
        const steps = stepsAt(event.clientY);
        startY.current = null;
        setActive(false);
        onDraft(0);
        if (steps !== 0) onCommit(steps);
      }}
      onPointerCancel={() => {
        startY.current = null;
        setActive(false);
        onDraft(0);
      }}
      onKeyDown={(event) => {
        const delta = event.key === "ArrowDown" || event.key === "ArrowRight" ? 1 : event.key === "ArrowUp" || event.key === "ArrowLeft" ? -1 : 0;
        if (!delta) return;
        event.preventDefault();
        if (resized(shift, edge, delta)) onCommit(delta);
      }}
    />
  );
}

export function RailChip({ person, focused, onToggleFocus }: { person: BoardStaff; focused: boolean; onToggleFocus: () => void }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: `rail:${person.id}`, data: { staffId: person.id, fromShiftId: null } });
  return (
    <div
      ref={setNodeRef}
      className="chip flex-1"
      data-dragging={isDragging}
      data-focus={focused}
      data-testid={`rail-${person.name}`}
      {...attributes}
      {...listeners}
      aria-label={`${person.name}, ${person.role}. Drag onto a shift to assign.`}
      onClick={onToggleFocus}
    >
      <span className="chip-name">{person.name}</span>
    </div>
  );
}

function AssignedChip({
  person,
  shift,
  bad,
  focused,
  onRemove,
}: {
  person: BoardStaff;
  shift: BoardShift;
  bad: boolean;
  focused: boolean;
  onRemove: () => void;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `on:${shift.id}:${person.id}`,
    data: { staffId: person.id, fromShiftId: shift.id },
    disabled: person.removed,
  });
  return (
    <div className="chip" data-bad={bad} data-focus={focused} data-former={person.removed} data-dragging={isDragging} data-staff={person.name}>
      <span
        ref={setNodeRef}
        id={chipDomId(shift.id, person.id)}
        className="chip-name"
        {...attributes}
        {...listeners}
        aria-label={`${person.name}, ${shiftName(shift)}${bad ? ", has a conflict" : ""}${person.removed ? ", no longer on staff" : ""}`}
        onKeyDown={(event) => {
          if (event.key === "Delete" || event.key === "Backspace") {
            event.preventDefault();
            onRemove();
            return;
          }
          listeners?.onKeyDown?.(event);
        }}
      >
        {person.name}
      </span>
      <button type="button" className="chip-x" aria-label={`Take ${person.name} off ${shiftName(shift)}`} onClick={onRemove}>
        ×
      </button>
    </div>
  );
}

export function ShiftCell({
  shift,
  usual,
  href,
  people,
  drop,
  hit,
  badStaff,
  focusStaffId,
  onRemove,
  onResize,
}: {
  shift: BoardShift;
  usual: string;
  href: string;
  people: BoardStaff[];
  drop: DropState | undefined;
  hit: boolean;
  badStaff: Set<string>;
  focusStaffId: string | null;
  onRemove: (person: BoardStaff) => void;
  onResize: (startsAt: string, endsAt: string) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `shift:${shift.id}`, data: { shiftId: shift.id } });
  const [draft, setDraft] = useState<{ edge: "start" | "end"; steps: number } | null>(null);
  const preview = draft ? resized(shift, draft.edge, draft.steps) : null;
  const shown = preview ?? shift;
  const missing = Math.max(0, shift.required - people.length);
  const extra = Math.max(0, people.length - shift.required);
  const commit = (edge: "start" | "end") => (steps: number) => {
    const next = resized(shift, edge, steps);
    if (next) onResize(next.startsAt, next.endsAt);
  };
  const draftTo = (edge: "start" | "end") => (steps: number) => setDraft(steps === 0 ? null : { edge, steps });

  return (
    <div
      ref={setNodeRef}
      className="cell"
      role="group"
      aria-label={`${dayName(shift.startsAt)} ${shift.label}, ${formatRange(shift)}, ${people.length} of ${shift.required} filled`}
      data-drop={drop && drop.state !== "self" ? drop.state : undefined}
      data-over={isOver}
      data-hit={hit}
      data-testid={`cell-${dayName(shift.startsAt).slice(0, 3)}-${shift.label}`}
    >
      {draft && preview && (
        <div
          className="resize-ghost"
          style={draft.edge === "start" ? { top: draft.steps * PX_PER_STEP, bottom: -1 } : { top: -1, bottom: -draft.steps * PX_PER_STEP }}
        />
      )}
      <Edge shift={shift} edge="start" onDraft={draftTo("start")} onCommit={commit("start")} />
      <div className="cell-time mono" data-custom={formatRange(shown) !== usual}>
        <Link href={href} scroll={false} aria-label={`Edit ${shiftName(shift)}, ${formatRange(shown)}`} title="Shift details">
          {formatRange(shown)}
        </Link>
        {shift.role && <span title={`${shift.role} only`}>{shift.role.slice(0, 5)}</span>}
      </div>
      {people.map((person) => (
        <AssignedChip
          key={person.id}
          person={person}
          shift={shift}
          bad={badStaff.has(person.id)}
          focused={focusStaffId === person.id}
          onRemove={() => onRemove(person)}
        />
      ))}
      {Array.from({ length: missing }, (_, i) => (
        <div key={i} className="slot-open">
          Open
        </div>
      ))}
      {extra > 0 && <div className="mono px-1 text-[10.5px] text-ink-2">+{extra} over</div>}
      <Edge shift={shift} edge="end" onDraft={draftTo("end")} onCommit={commit("end")} />
    </div>
  );
}
