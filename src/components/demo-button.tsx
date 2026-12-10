"use client";

import { useFormStatus } from "react-dom";
import { startDemo } from "@/actions/session";

function Submit({ large, label, variant }: { large: boolean; label: string; variant: "mark" | "graphite" }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={`btn ${variant === "mark" ? "btn-mark" : "btn-graphite"} ${large ? "btn-lg" : ""}`} disabled={pending} aria-live="polite">
      {pending ? "Setting up your pharmacy…" : label}
      {!pending && <span aria-hidden="true">→</span>}
    </button>
  );
}

/** One click: signs in as the demo owner and opens a private copy of the seeded pharmacy. */
export function DemoButton({ large = false, label = "Try the demo", variant = "mark" }: { large?: boolean; label?: string; variant?: "mark" | "graphite" }) {
  return (
    <form action={startDemo}>
      <Submit large={large} label={label} variant={variant} />
    </form>
  );
}
