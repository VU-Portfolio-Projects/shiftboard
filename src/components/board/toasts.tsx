"use client";

import type { Toast } from "./use-board";

export function Toasts({ toasts, dismiss }: { toasts: Toast[]; dismiss: (id: number) => void }) {
  return (
    <div className="toasts" data-testid="toasts">
      {/* Two live regions: moves are polite, failures interrupt. */}
      <div role="status" aria-live="polite" className="grid gap-1.5">
        {toasts
          .filter((t) => t.tone === "info")
          .map((t) => (
            <div key={t.id} className="toast" data-tone="info">
              <span className="flex-1">{t.text}</span>
              {t.action && (
                <button
                  type="button"
                  className="toast-undo"
                  onClick={() => {
                    t.action?.run();
                    dismiss(t.id);
                  }}
                >
                  {t.action.label}
                </button>
              )}
            </div>
          ))}
      </div>
      <div role="alert" className="grid gap-1.5">
        {toasts
          .filter((t) => t.tone === "error")
          .map((t) => (
            <div key={t.id} className="toast" data-tone="error">
              <span className="flex-1">{t.text}</span>
              <button type="button" onClick={() => dismiss(t.id)} aria-label="Dismiss message">
                ✕
              </button>
            </div>
          ))}
      </div>
    </div>
  );
}
