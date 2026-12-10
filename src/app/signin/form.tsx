"use client";

import { useActionState } from "react";
import { signInWithPassword, type SignInState } from "@/actions/session";

const initial: SignInState = { error: null, email: "owner@sribalaji.example" };

export function SignInForm() {
  const [state, action, pending] = useActionState(signInWithPassword, initial);
  return (
    <form action={action} className="grid gap-3" noValidate>
      <label className="field">
        Email
        <input className="input" name="email" type="email" autoComplete="username" defaultValue={state.email} required />
      </label>
      <label className="field">
        Password
        <input className="input" name="password" type="password" autoComplete="current-password" defaultValue="shiftboard-demo" required />
      </label>
      {state.error && (
        <p role="alert" className="text-[13px] font-semibold text-bad">
          {state.error}
        </p>
      )}
      <button type="submit" className="btn btn-ink !min-h-[40px]" disabled={pending}>
        {pending ? "Signing in…" : "Sign in"}
      </button>
      <p className="text-xs text-ink-2">
        Demo details: <span className="mono">owner@sribalaji.example</span> / <span className="mono">shiftboard-demo</span>. There is no signup: this is a portfolio demo.
      </p>
    </form>
  );
}
