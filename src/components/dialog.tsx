"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * A native <dialog> opened as a modal: the browser traps focus, closes on Escape and
 * returns focus to whatever opened it. Clicking the backdrop closes it too.
 */
export function Dialog({
  open,
  onClose,
  className = "dialog",
  labelledBy,
  label,
  children,
}: {
  open: boolean;
  onClose: () => void;
  className?: string;
  labelledBy?: string;
  label?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className={className}
      aria-labelledby={labelledBy}
      aria-label={label}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === ref.current) onClose();
      }}
    >
      {open ? children : null}
    </dialog>
  );
}
