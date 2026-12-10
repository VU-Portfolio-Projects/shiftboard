"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useOptimistic, useRef, useState, useTransition } from "react";
import { applyBoardOps } from "@/actions/assign";
import { applyOps, evaluate, type Op } from "@/lib/rules";
import type { BoardData } from "@/server/data";
import { reduceView, toInput, type Command, type View } from "./model";

export type Toast = { id: number; text: string; tone: "info" | "error"; action?: { label: string; run: () => void } };

const ROLLED_BACK = "Your change was rolled back.";

/**
 * The board's state machine: an optimistic view on top of the server's data, a stack of
 * reversible commands for undo and redo, and the toasts that report on both.
 */
export function useBoard(data: BoardData) {
  const router = useRouter();
  const base = useMemo<View>(() => ({ shifts: data.shifts, assignments: data.assignments }), [data.shifts, data.assignments]);
  const [view, addOptimistic] = useOptimistic(base, (current: View, ops: Op[]) => reduceView(data, current, ops));
  const [saving, startTransition] = useTransition();
  const [undoStack, setUndoStack] = useState<Command[]>([]);
  const [redoStack, setRedoStack] = useState<Command[]>([]);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextToast = useRef(1);
  const channel = useRef<BroadcastChannel | null>(null);

  const input = useMemo(() => toInput(data, view), [data, view]);
  const conflicts = useMemo(() => evaluate(input), [input]);

  const dismiss = useCallback((id: number) => setToasts((list) => list.filter((t) => t.id !== id)), []);
  const toast = useCallback(
    (text: string, options: { tone?: Toast["tone"]; action?: Toast["action"] } = {}) => {
      const id = nextToast.current++;
      const tone = options.tone ?? "info";
      // One info toast at a time keeps Undo pointing at the latest move; errors stack until read.
      setToasts((list) => [...list.filter((t) => t.tone === "error").slice(-2), { id, text, tone, action: options.action }]);
      window.setTimeout(() => dismiss(id), tone === "error" ? 9000 : 6000);
    },
    [dismiss],
  );

  // A second tab, or another device: pick up changes when the tab is looked at again,
  // straight away from tabs in the same browser, and every 20 seconds while visible.
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const bc = "BroadcastChannel" in window ? new BroadcastChannel(`shiftboard:${data.business.slug}`) : null;
    channel.current = bc;
    bc?.addEventListener("message", refresh);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    const timer = window.setInterval(refresh, 20_000);
    return () => {
      bc?.close();
      channel.current = null;
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
      window.clearInterval(timer);
    };
  }, [router, data.business.slug]);

  const announceChange = useCallback(() => channel.current?.postMessage("changed"), []);

  const send = useCallback(
    (ops: Op[], onFail: (error: string) => void) => {
      startTransition(async () => {
        addOptimistic(ops);
        let error: string | null = null;
        try {
          const result = await applyBoardOps({ biz: data.business.slug, weekStart: data.weekStart, ops });
          if (!result.ok) error = result.error;
        } catch {
          error = navigator.onLine ? "The server could not be reached." : "You are offline.";
          router.refresh();
        }
        if (error) onFail(error);
        else announceChange();
      });
    },
    [addOptimistic, announceChange, data.business.slug, data.weekStart, router],
  );

  const undoRef = useRef<() => void>(() => {});
  const redoRef = useRef<() => void>(() => {});

  /** Runs a new command: checks it locally, shows it at once, then confirms with the server. */
  const run = useCallback(
    (command: Command): boolean => {
      const check = applyOps(input, command.forward);
      if (!check.ok) {
        toast(check.message, { tone: "error" });
        return false;
      }
      setUndoStack((stack) => [...stack.slice(-49), command]);
      setRedoStack([]);
      toast(command.label, { action: { label: "Undo", run: () => undoRef.current() } });
      send(command.forward, (error) => {
        setUndoStack((stack) => stack.filter((c) => c !== command));
        toast(`${error} ${ROLLED_BACK}`, { tone: "error" });
      });
      return true;
    },
    [input, send, toast],
  );

  const undo = useCallback(() => {
    const command = undoStack.at(-1);
    if (!command) {
      toast("Nothing to undo.");
      return;
    }
    setUndoStack((stack) => stack.slice(0, -1));
    setRedoStack((stack) => [...stack, command]);
    toast(`Undone: ${command.label}`, { action: { label: "Redo", run: () => redoRef.current() } });
    send(command.back, (error) => {
      setRedoStack((stack) => stack.filter((c) => c !== command));
      toast(`Could not undo. ${error}`, { tone: "error" });
    });
  }, [send, toast, undoStack]);

  const redo = useCallback(() => {
    const command = redoStack.at(-1);
    if (!command) {
      toast("Nothing to redo.");
      return;
    }
    setRedoStack((stack) => stack.slice(0, -1));
    setUndoStack((stack) => [...stack, command]);
    toast(`Redone: ${command.label}`, { action: { label: "Undo", run: () => undoRef.current() } });
    send(command.forward, (error) => {
      setUndoStack((stack) => stack.filter((c) => c !== command));
      toast(`Could not redo. ${error}`, { tone: "error" });
    });
  }, [redoStack, send, toast]);

  useEffect(() => {
    undoRef.current = undo;
    redoRef.current = redo;
  }, [undo, redo]);

  return {
    view,
    input,
    conflicts,
    saving,
    run,
    undo,
    redo,
    canUndo: undoStack.length > 0,
    canRedo: redoStack.length > 0,
    toasts,
    toast,
    dismiss,
    announceChange,
  };
}

export type BoardApi = ReturnType<typeof useBoard>;
