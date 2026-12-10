import type { Metadata } from "next";
import { DemoButton } from "@/components/demo-button";
import { Logo } from "@/components/logo";
import { SignInForm } from "./form";

export const metadata: Metadata = { title: "Owner sign in" };

export default function SignIn() {
  return (
    <main className="mx-auto grid w-full max-w-[400px] flex-1 content-center gap-5 px-4 py-10">
      <Logo />
      <div className="grid gap-1">
        <h1 className="text-2xl font-extrabold tracking-tight">Owner sign in</h1>
        <p className="text-[13.5px] text-ink-2">Owners plan and publish the week. Staff never sign in: they use the personal link the owner sends them.</p>
      </div>

      <section className="panel grid gap-3 p-4" aria-labelledby="demo-title">
        <h2 id="demo-title" className="text-[15px] font-bold">
          Just looking? <span className="marked">One click.</span>
        </h2>
        <p className="text-[13px] text-ink-2">Opens your own private copy of Sri Balaji Pharmacy: 8 staff, a full week, one gap to fill. Nothing you do affects anyone else.</p>
        <DemoButton large label="Sign in as the demo owner" />
      </section>

      <section className="grid gap-3" aria-labelledby="form-title">
        <h2 id="form-title" className="text-[13px] font-bold uppercase tracking-wider text-ink-2">
          Or type the demo details
        </h2>
        <SignInForm />
      </section>
    </main>
  );
}
