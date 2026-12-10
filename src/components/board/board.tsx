"use client";

import {
  closestCenter,
  DndContext,
  DragOverlay,
  KeyboardCode,
  KeyboardSensor,
  MouseSensor,
  pointerWithin,
  TouchSensor,
  useSensor,
  useSensors,
  type Announcements,
  type CollisionDetection,
  type DragEndEvent,
  type KeyboardCoordinateGetter,
} from "@dnd-kit/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { signOutAction } from "@/actions/session";
import { createShift } from "@/actions/shift";
import { copyLastWeek, startFromTemplates } from "@/actions/week";
import { Dialog } from "@/components/dialog";
import { Logo } from "@/components/logo";
import { ThemeToggle, toggleTheme } from "@/components/theme-toggle";
import { addDays, coverageForDay, dayName, dayShort, describeConflict, formatDate, formatRange, weeklyMinutes } from "@/lib/rules";
import type { BoardData, BoardShift, BoardStaff } from "@/server/data";
import { Agenda } from "./agenda";
import { chipDomId, ShiftCell } from "./cells";
import { PublishDialog, StaffLinks } from "./dialogs";
import { assignCommand, buildRows, dropState, resizeCommand, shiftName, unassignCommand, type DropState } from "./model";
import { Palette, type PaletteAction } from "./palette";
import { ConflictsPanel, hitShiftIds, SwapsPanel } from "./panels";
import { Rail } from "./rail";
import { Toasts } from "./toasts";
import { useBoard } from "./use-board";

type Dragging = { staffId: string; fromShiftId: string | null };
const LEVEL_TEXT = { ok: "covered", warn: "covered, rule broken", short: "short", none: "no shifts" } as const;

/**
 * Mouse and touch use what is under the pointer. The keyboard has no pointer, so it uses the
 * cell the chip's centre is inside. Just after pick-up that is nothing, so a stray second
 * Space cannot drop the chip somewhere the user never chose.
 */
const collisions: CollisionDetection = (args) => {
  if (args.pointerCoordinates) return pointerWithin(args);
  const { collisionRect } = args;
  const x = collisionRect.left + collisionRect.width / 2;
  const y = collisionRect.top + collisionRect.height / 2;
  const under = args.droppableContainers.filter((container) => {
    const rect = args.droppableRects.get(container.id);
    return rect && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
  });
  return closestCenter({ ...args, droppableContainers: under });
};

/**
 * Keyboard drag: each arrow press jumps to the next drop target in that direction,
 * preferring the same row or column, instead of nudging by a few pixels.
 */
const jumpToNeighbour: KeyboardCoordinateGetter = (event, { currentCoordinates, context }) => {
  const { collisionRect, droppableRects, droppableContainers } = context;
  const code = event.code;
  if (code !== KeyboardCode.Right && code !== KeyboardCode.Left && code !== KeyboardCode.Down && code !== KeyboardCode.Up) return undefined;
  event.preventDefault();
  if (!collisionRect) return undefined;
  const cx = collisionRect.left + collisionRect.width / 2;
  const cy = collisionRect.top + collisionRect.height / 2;
  let best: { dx: number; dy: number; cost: number } | null = null;
  for (const container of droppableContainers.getEnabled()) {
    const rect = droppableRects.get(container.id);
    if (!rect) continue;
    const dx = rect.left + rect.width / 2 - cx;
    const dy = rect.top + rect.height / 2 - cy;
    const along = code === KeyboardCode.Right ? dx : code === KeyboardCode.Left ? -dx : code === KeyboardCode.Down ? dy : -dy;
    const across = code === KeyboardCode.Right || code === KeyboardCode.Left ? Math.abs(dy) : Math.abs(dx);
    if (along < 10) continue;
    const cost = along + across * 4;
    if (!best || cost < best.cost) best = { dx, dy, cost };
  }
  return best ? { x: currentCoordinates.x + best.dx, y: currentCoordinates.y + best.dy } : undefined;
};

export function Board({ data, today }: { data: BoardData; today: string }) {
  const router = useRouter();
  const api = useBoard(data);
  const { view, input, conflicts } = api;
  const base = `/b/${data.business.slug}/week/${data.weekStart}`;
  const [dragging, setDragging] = useState<Dragging | null>(null);
  const [overShiftId, setOverShiftId] = useState<string | null>(null);
  const [focusStaffId, setFocusStaffId] = useState<string | null>(null);
  const [hitId, setHitId] = useState<string | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [linksOpen, setLinksOpen] = useState(false);
  const [working, startWork] = useTransition();

  const { days, rows, weekShifts } = useMemo(() => buildRows(view.shifts, data.weekStart), [view.shifts, data.weekStart]);
  const staffById = useMemo(() => new Map(data.staff.map((s) => [s.id, s])), [data.staff]);
  const shiftById = useMemo(() => new Map(view.shifts.map((s) => [s.id, s])), [view.shifts]);
  const minutes = useMemo(() => weeklyMinutes(input), [input]);
  const peopleOn = useCallback(
    (shiftId: string): BoardStaff[] => view.assignments.filter((a) => a.shiftId === shiftId).flatMap((a) => staffById.get(a.staffId) ?? []),
    [view.assignments, staffById],
  );
  const badByShift = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const c of conflicts) {
      if (c.kind === "unfilled") continue;
      for (const id of c.shiftIds) map.set(id, (map.get(id) ?? new Set()).add(c.staffId));
    }
    return map;
  }, [conflicts]);
  const hitShifts = useMemo(() => hitShiftIds(conflicts, hitId), [conflicts, hitId]);

  const drops = useMemo(() => {
    const map = new Map<string, DropState>();
    if (dragging) for (const s of weekShifts) map.set(s.id, dropState(input, dragging.staffId, s, dragging.fromShiftId));
    return map;
  }, [dragging, input, weekShifts]);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 4 } }),
    // A short press-and-hold, so a swipe still scrolls the page on a tablet.
    useSensor(TouchSensor, { activationConstraint: { delay: 160, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: jumpToNeighbour }),
  );

  const assign = useCallback(
    (staffId: string, shiftId: string, fromShiftId: string | null = null) => {
      const person = staffById.get(staffId);
      const shift = shiftById.get(shiftId);
      if (!person || !shift) return false;
      return api.run(assignCommand(person, shift, fromShiftId ? (shiftById.get(fromShiftId) ?? null) : null));
    },
    [api, shiftById, staffById],
  );
  const unassign = useCallback(
    (staffId: string, shiftId: string) => {
      const person = staffById.get(staffId);
      const shift = shiftById.get(shiftId);
      if (person && shift) api.run(unassignCommand(person, shift));
    },
    [api, shiftById, staffById],
  );

  const onDragEnd = (event: DragEndEvent) => {
    const drag = event.active.data.current as Dragging | undefined;
    const overId = event.over ? String(event.over.id) : null;
    const byKeyboard = event.activatorEvent instanceof KeyboardEvent;
    setDragging(null);
    setOverShiftId(null);
    if (!drag || !overId) return;
    if (overId === "rail") {
      if (drag.fromShiftId) unassign(drag.staffId, drag.fromShiftId);
      return;
    }
    const shiftId = overId.replace(/^shift:/, "");
    if (shiftId === drag.fromShiftId) return;
    const ok = assign(drag.staffId, shiftId, drag.fromShiftId);
    // After a keyboard drop the chip is a new element; move focus to it so the user is not lost.
    if (ok && byKeyboard) window.setTimeout(() => document.getElementById(chipDomId(shiftId, drag.staffId))?.focus(), 60);
  };

  const describeOver = useCallback(
    (drag: Dragging, overId: string | number | undefined) => {
      const name = staffById.get(drag.staffId)?.name ?? "Chip";
      if (overId === undefined) return `${name} is not over a shift.`;
      if (overId === "rail") return `${name} over the staff list. Drop to take them off the shift.`;
      const shift = shiftById.get(String(overId).replace(/^shift:/, ""));
      if (!shift) return "";
      const drop = dropState(input, drag.staffId, shift, drag.fromShiftId);
      const where = `${dayName(shift.startsAt)} ${shift.label}, ${formatRange(shift)}`;
      if (drop.state === "self") return `${name} over ${where}, where they already are.`;
      if (drop.state === "no") return `${name} over ${where}. Not allowed: ${drop.message}`;
      if (drop.state === "warn") {
        const after = { ...input, assignments: [...input.assignments, { shiftId: shift.id, staffId: drag.staffId }] };
        return `${name} over ${where}. Allowed, but it breaks a rule: ${describeConflict(drop.added[0]!, after).detail}`;
      }
      return `${name} over ${where}. No conflicts.`;
    },
    [input, shiftById, staffById],
  );

  const announcements: Announcements = {
    onDragStart: ({ active }) => {
      const drag = active.data.current as Dragging;
      return `Picked up ${staffById.get(drag.staffId)?.name}. Use the arrow keys to move between shifts, Space to drop, Escape to cancel.`;
    },
    onDragOver: ({ active, over }) => describeOver(active.data.current as Dragging, over?.id),
    onDragEnd: ({ active, over }) => {
      const drag = active.data.current as Dragging;
      const name = staffById.get(drag.staffId)?.name;
      if (!over) return `${name} was put back.`;
      if (over.id === "rail") return drag.fromShiftId ? `${name} was taken off the shift.` : `${name} was put back.`;
      const shift = shiftById.get(String(over.id).replace(/^shift:/, ""));
      if (!shift) return "";
      const drop = dropState(input, drag.staffId, shift, drag.fromShiftId);
      if (drop.state === "self") return `${name} stays on ${shiftName(shift)}.`;
      if (drop.state === "no") return `Not dropped. ${drop.message}`;
      return `${name} dropped on ${shiftName(shift)}.${drop.state === "warn" ? " This breaks a rule. See the checks list." : ""}`;
    },
    onDragCancel: ({ active }) => `Cancelled. ${staffById.get((active.data.current as Dragging).staffId)?.name} was put back.`,
  };

  // Cmd/Ctrl+Z, Shift+Cmd/Ctrl+Z (or Ctrl+Y), Cmd/Ctrl+K.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
      const k = event.key.toLowerCase();
      if (k === "k") {
        event.preventDefault();
        setPaletteOpen((open) => !open);
        return;
      }
      const target = event.target as HTMLElement | null;
      const typing = target?.matches("input, textarea, select, [contenteditable=true]");
      if (typing || document.querySelector("dialog[open]")) return;
      if (k === "z" && !event.shiftKey) {
        event.preventDefault();
        api.undo();
      } else if ((k === "z" && event.shiftKey) || k === "y") {
        event.preventDefault();
        api.redo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [api]);

  const fillWeek = (kind: "copy" | "templates") =>
    startWork(async () => {
      const args = { biz: data.business.slug, weekStart: data.weekStart };
      try {
        if (kind === "copy") {
          const r = await copyLastWeek(args);
          if (r.ok) api.toast(`Copied ${r.shifts} shifts and ${r.assignments} assignments from last week.${r.left ? ` ${r.left} left open: those people are no longer on staff.` : ""}`);
          else api.toast(r.error, { tone: "error" });
        } else {
          const r = await startFromTemplates(args);
          if (r.ok) api.toast(`Added ${r.shifts} empty shifts from your templates.`);
          else api.toast(r.error, { tone: "error" });
        }
        api.announceChange();
      } catch {
        api.toast("The server could not be reached. Nothing was changed.", { tone: "error" });
      }
    });

  const addShift = (day: string, label: string) =>
    startWork(async () => {
      const like = weekShifts.find((s) => s.label === label);
      if (!like) return;
      const r = await createShift({ biz: data.business.slug, day, label, role: like.role ?? "", required: like.required, start: like.startsAt.slice(11), end: like.endsAt.slice(11) });
      if (r.ok) {
        api.toast(`Added a ${label.toLowerCase()} shift on ${dayName(day)}. Open it to change the details.`);
        api.announceChange();
      } else api.toast(r.error, { tone: "error" });
    });

  const prevWeek = addDays(data.weekStart, -7);
  const nextWeek = addDays(data.weekStart, 7);
  const edited = data.status === "draft" && data.publishedAt !== null;
  const empty = weekShifts.length === 0;

  const actions: PaletteAction[] = [
    { id: "publish", title: "Publish this week", hint: "Asks first if there are conflicts", run: () => setPublishOpen(true), disabled: empty },
    { id: "undo", title: "Undo", hint: "Ctrl/Cmd Z", run: api.undo, disabled: !api.canUndo },
    { id: "redo", title: "Redo", hint: "Shift Ctrl/Cmd Z", run: api.redo, disabled: !api.canRedo },
    { id: "next", title: "Go to next week", hint: `Week of ${formatDate(nextWeek)}`, run: () => router.push(`/b/${data.business.slug}/week/${nextWeek}`) },
    { id: "prev", title: "Go to previous week", hint: `Week of ${formatDate(prevWeek)}`, run: () => router.push(`/b/${data.business.slug}/week/${prevWeek}`) },
    { id: "copy", title: "Copy last week into this week", hint: "Only on an empty week", run: () => fillWeek("copy"), disabled: !empty || !data.canCopyLastWeek },
    { id: "links", title: "Staff links", hint: "Open or copy a personal schedule link", run: () => setLinksOpen(true) },
    { id: "theme", title: "Switch light / dark", run: toggleTheme },
  ];

  const draggedPerson = dragging ? staffById.get(dragging.staffId) : null;
  const overDrop = overShiftId ? drops.get(overShiftId) : undefined;
  const overShift = overShiftId ? shiftById.get(overShiftId) : undefined;

  return (
    <div className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col gap-3 px-2.5 pb-28 pt-2.5 sm:px-4">
      <header className="flex flex-wrap items-center gap-x-2 gap-y-2 sm:gap-x-3">
        <Logo />
        <span className="hidden h-5 w-px bg-line sm:block" aria-hidden="true" />
        <h1 className="text-[15px] font-bold">{data.business.name}</h1>
        <span className="mono ml-auto text-[11px] text-ink-2 max-sm:basis-12 max-sm:text-right" aria-live="polite" data-testid="save-state">
          {api.saving ? "saving…" : "saved"}
        </span>
        <span className="basis-full sm:hidden" aria-hidden="true" />
        <button type="button" className="btn" onClick={() => setPaletteOpen(true)} aria-keyshortcuts="Control+K Meta+K">
          <span className="hidden sm:inline">Assign by typing</span>
          <span className="sm:hidden">Assign</span>
          <span className="kbd max-sm:hidden">⌘K</span>
        </button>
        <div className="flex">
          <button type="button" className="btn btn-icon rounded-r-none" onClick={api.undo} disabled={!api.canUndo} aria-label="Undo" title="Undo (Ctrl/Cmd+Z)" aria-keyshortcuts="Control+Z Meta+Z">
            ↶
          </button>
          <button type="button" className="btn btn-icon -ml-px rounded-l-none" onClick={api.redo} disabled={!api.canRedo} aria-label="Redo" title="Redo (Shift+Ctrl/Cmd+Z)">
            ↷
          </button>
        </div>
        <button type="button" className="btn" onClick={() => setLinksOpen(true)} aria-label="Staff links">
          <span className="max-sm:hidden">Staff links</span>
          <span className="sm:hidden">Links</span>
        </button>
        <ThemeToggle />
        <button
          type="button"
          className="btn btn-quiet max-sm:ml-auto max-sm:px-1.5"
          disabled={working}
          onClick={() =>
            startWork(async () => {
              await signOutAction();
              // A full page load on purpose: it drops every cached and preserved owner page.
              // eslint-disable-next-line @next/next/no-location-assign-relative-destination
              window.location.assign("/");
            })
          }
        >
          Sign out
        </button>
      </header>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-y border-line py-2">
        <nav className="flex items-center gap-1" aria-label="Week">
          <Link href={`/b/${data.business.slug}/week/${prevWeek}`} className="btn btn-icon" aria-label={`Previous week, ${formatDate(prevWeek)}`}>
            ←
          </Link>
          <h2 className="px-1.5 text-[17px] font-bold tracking-tight">
            Week of <span className="mono">{formatDate(data.weekStart)}</span>
          </h2>
          <Link href={`/b/${data.business.slug}/week/${nextWeek}`} className="btn btn-icon" aria-label={`Next week, ${formatDate(nextWeek)}`}>
            →
          </Link>
        </nav>
        <span className={`badge ${data.status === "published" ? "badge-published" : "badge-draft"}`} data-testid="week-status">
          {data.status === "published" ? "Published" : edited ? "Draft · edited since publishing" : "Draft"}
        </span>
        {edited && <span className="text-xs text-ink-2">Staff still see the last published version.</span>}
        <span className="ml-auto text-xs text-ink-2">
          Rest rule <b className="mono text-ink">{data.business.restHours}h</b>
        </span>
        <button type="button" className="btn btn-mark" onClick={() => setPublishOpen(true)} disabled={empty}>
          {data.status === "published" ? "Publish again" : "Publish"}
        </button>
      </div>

      {empty ? (
        <section className="panel mx-auto mt-6 grid max-w-md gap-3 p-6 text-center" data-testid="empty-week">
          <h2 className="text-lg font-bold">
            Nothing planned for the <span className="marked">week of {formatDate(data.weekStart)}</span> yet
          </h2>
          <p className="text-[13px] text-ink-2">Start from last week and adjust, or lay out your usual empty shifts and fill them in.</p>
          <div className="flex flex-wrap justify-center gap-2">
            <button type="button" className="btn btn-mark" disabled={working || !data.canCopyLastWeek} onClick={() => fillWeek("copy")}>
              {working ? "Working…" : "Copy last week"}
            </button>
            <button type="button" className="btn" disabled={working || !data.hasTemplates} onClick={() => fillWeek("templates")}>
              Start from templates
            </button>
          </div>
          {!data.canCopyLastWeek && <p className="text-xs text-ink-2">Last week has no shifts to copy.</p>}
        </section>
      ) : (
        <>
          <DndContext
            id="board-dnd"
            sensors={sensors}
            collisionDetection={collisions}
            accessibility={{
              announcements,
              screenReaderInstructions: { draggable: "Press Space to pick up. Arrow keys move between shifts. Space drops. Escape cancels. Delete takes the person off a shift." },
            }}
            onDragStart={(event) => setDragging(event.active.data.current as Dragging)}
            onDragOver={(event) => setOverShiftId(event.over && event.over.id !== "rail" ? String(event.over.id).replace(/^shift:/, "") : null)}
            onDragEnd={onDragEnd}
            onDragCancel={() => {
              setDragging(null);
              setOverShiftId(null);
            }}
          >
            <div className="only-board grid items-start gap-3 xl:grid-cols-[212px_minmax(0,1fr)_264px]">
              <Rail data={data} api={api} minutes={minutes} dropActive={Boolean(dragging?.fromShiftId)} focusStaffId={focusStaffId} setFocusStaffId={setFocusStaffId} />

              <section aria-label={`Shifts, week of ${formatDate(data.weekStart)}`}>
                <div className="board">
                  <div />
                  {days.map((day) => {
                    const cover = coverageForDay(input, conflicts, day);
                    return (
                      <div key={day} className="day-head" data-today={day === today} data-testid={`day-${dayShort(day)}`}>
                        <div className="flex items-baseline justify-between gap-1">
                          <span className="text-[12.5px] font-bold">
                            {dayShort(day)} <span className="mono font-medium opacity-70">{Number(day.slice(8))}</span>
                          </span>
                          <span className="mono text-[10.5px] opacity-80">
                            {cover.level === "none" ? "–" : `${cover.filled}/${cover.required}`}
                          </span>
                        </div>
                        <div className="cover" data-level={cover.level} role="img" aria-label={`${dayName(day)}: ${cover.filled} of ${cover.required} slots filled, ${LEVEL_TEXT[cover.level]}`} />
                      </div>
                    );
                  })}
                  {rows.map((row) => (
                    <div key={row.label} className="contents">
                      <div className="row-label">
                        <span>{row.label}</span>
                        <span className="mono text-[10.5px] font-medium text-ink-2">{row.usual}</span>
                      </div>
                      {row.cells.map((cellShifts, i) => (
                        <div key={days[i]} className="grid content-start gap-1">
                          {cellShifts.length === 0 ? (
                            <button type="button" className="cell-empty" disabled={working} onClick={() => addShift(days[i]!, row.label)} aria-label={`Add a ${row.label.toLowerCase()} shift on ${dayName(days[i]!)}`} title="Add shift">
                              +
                            </button>
                          ) : (
                            cellShifts.map((shift: BoardShift) => (
                              <ShiftCell
                                key={shift.id}
                                shift={shift}
                                usual={row.usual}
                                href={`${base}/shift/${shift.id}`}
                                people={peopleOn(shift.id)}
                                drop={drops.get(shift.id)}
                                hit={hitShifts.has(shift.id)}
                                badStaff={badByShift.get(shift.id) ?? new Set()}
                                focusStaffId={focusStaffId}
                                onRemove={(person) => api.run(unassignCommand(person, shift))}
                                onResize={(startsAt, endsAt) => api.run(resizeCommand(shift, startsAt, endsAt))}
                              />
                            ))
                          )}
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
                <p className="mt-2 text-xs text-ink-2">
                  Drag a name onto a shift. Drag between days to move, back to the staff list to remove. Drag a shift&apos;s top or bottom edge to change its hours. Keyboard: <span className="kbd">Space</span> pick up, <span className="kbd">←↑↓→</span> move,{" "}
                  <span className="kbd">Space</span> drop.
                </p>
                {dragging && overShift && overDrop && overDrop.state !== "self" && (
                  <div className="drop-hint" data-testid="drop-hint">
                    <b>
                      {draggedPerson?.name} → {dayShort(overShift.startsAt)} {overShift.label.toLowerCase()}:
                    </b>{" "}
                    {overDrop.state === "ok" && <span className="text-ok">no conflicts.</span>}
                    {overDrop.state === "no" && <span className="text-bad">{overDrop.message}</span>}
                    {overDrop.state === "warn" && (
                      <span className="text-warn">
                        allowed, but {describeConflict(overDrop.added[0]!, { ...input, assignments: [...input.assignments, { shiftId: overShift.id, staffId: dragging.staffId }] }).detail}
                      </span>
                    )}
                  </div>
                )}
              </section>

              <aside className="grid gap-3 md:grid-cols-2 xl:grid-cols-1">
                <SwapsPanel data={data} input={input} api={api} />
                <ConflictsPanel conflicts={conflicts} input={input} hitId={hitId} setHitId={setHitId} />
              </aside>
            </div>
            <DragOverlay dropAnimation={null}>{draggedPerson ? <div className="chip chip-lifted">{draggedPerson.name}</div> : null}</DragOverlay>
          </DndContext>

          <div className="only-agenda grid gap-3">
            <SwapsPanel data={data} input={input} api={api} />
          </div>
          <Agenda data={data} api={api} days={days} weekShifts={weekShifts} input={input} conflicts={conflicts} today={today} minutes={minutes} />
        </>
      )}

      <Palette open={paletteOpen} onClose={() => setPaletteOpen(false)} data={data} input={input} weekShifts={weekShifts} actions={actions} onAssign={assign} onUnassign={unassign} />
      <PublishDialog open={publishOpen} onClose={() => setPublishOpen(false)} data={data} input={input} conflicts={conflicts} api={api} />
      <Dialog open={linksOpen} onClose={() => setLinksOpen(false)} labelledBy="links-title">
        <div className="grid gap-3 p-4">
          <h2 id="links-title" className="text-base font-bold">
            Personal schedule links
          </h2>
          <p className="text-[13px] text-ink-2">Each link shows one person their published shifts. No login needed. Unpublished changes stay private.</p>
          <StaffLinks data={data} api={api} />
          <div className="flex justify-end">
            <button type="button" className="btn" onClick={() => setLinksOpen(false)}>
              Close
            </button>
          </div>
        </div>
      </Dialog>
      <Toasts toasts={api.toasts} dismiss={api.dismiss} />
    </div>
  );
}
