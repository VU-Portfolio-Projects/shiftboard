"use server";

import { AuthError } from "next-auth";
import { redirect } from "next/navigation";
import { z } from "zod";
import { auth, DEMO_EMAIL, DEMO_PASSWORD, signIn, signOut } from "@/auth";
import { getBusiness } from "@/server/data";

/** One click: reuse this browser's demo if it is still there, otherwise make a fresh copy. */
export async function startDemo(): Promise<void> {
  const session = await auth();
  if (session?.user?.bizSlug && (await getBusiness(session.user.bizSlug))) redirect("/b");
  await signIn("credentials", { email: DEMO_EMAIL, password: DEMO_PASSWORD, redirectTo: "/b" });
}

const Form = z.object({
  email: z.string().trim().min(1, "Enter the email").max(200),
  password: z.string().min(1, "Enter the password").max(200),
});

export type SignInState = { error: string | null; email: string };

export async function signInWithPassword(_previous: SignInState, formData: FormData): Promise<SignInState> {
  const parsed = Form.safeParse({ email: formData.get("email"), password: formData.get("password") });
  const email = typeof formData.get("email") === "string" ? String(formData.get("email")) : "";
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form", email };
  try {
    await signIn("credentials", { ...parsed.data, redirectTo: "/b" });
  } catch (error) {
    if (error instanceof AuthError) {
      return { error: "That email and password do not match. Use the demo details shown below, or the one-click button.", email };
    }
    throw error; // the redirect on success
  }
  return { error: null, email };
}

/** Clears the session cookie. The client then does a full page load of "/", which also drops cached owner pages. */
export async function signOutAction(): Promise<void> {
  await signOut({ redirect: false });
}
