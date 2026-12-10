"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { requestSwap } from "@/actions/swap";

export function SwapForm({ token, assignmentId, colleagues, what }: { token: string; assignmentId: string; colleagues: { id: string; name: string }[]; what: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (sent) {
    return (
      <p className="text-[13px] font-semibold text-warn" role="status">
        Asked {sent} to take it. Waiting for the owner.
      </p>
    );
  }
  if (!open) {
    return (
      <button type="button" className="btn justify-self-start" onClick={() => setOpen(true)} aria-label={`Ask to swap ${what}`}>
        Ask to swap
      </button>
    );
  }
  return (
    <form
      className="grid gap-2 rounded-md bg-surface-2 p-2.5"
      action={(form) =>
        start(async () => {
          setError(null);
          const toStaffId = String(form.get("to") ?? "");
          try {
            const result = await requestSwap({ token, assignmentId, toStaffId });
            if (result.ok) {
              setSent(colleagues.find((c) => c.id === toStaffId)?.name ?? "them");
              router.refresh();
            } else setError(result.error);
          } catch {
            setError("No connection. Your request was not sent. Try again.");
          }
        })
      }
    >
      <label className="field">
        Who could take {what}?
        <select name="to" className="input !min-h-[44px]" required defaultValue="">
          <option value="" disabled>
            Pick a colleague
          </option>
          {colleagues.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      {error && (
        <p role="alert" className="text-[13px] font-semibold text-bad">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" className="btn btn-ink !min-h-[44px] flex-1" disabled={pending}>
          {pending ? "Sending…" : "Send to the owner"}
        </button>
        <button type="button" className="btn !min-h-[44px]" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
      <p className="text-xs text-ink-2">Nothing changes until the owner approves.</p>
    </form>
  );
}
