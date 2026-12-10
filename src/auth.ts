import "server-only";
import NextAuth from "next-auth";
import { io } from "next/cache";
import Credentials from "next-auth/providers/credentials";
import { z } from "zod";
import { authConfig } from "./auth.config";
import "./env";
import { cloneDemoBusiness } from "./server/data";

export const DEMO_EMAIL = "owner@sribalaji.example";
export const DEMO_PASSWORD = "shiftboard-demo";

const Login = z.object({ email: z.string().trim().toLowerCase().email(), password: z.string().min(1).max(200) });

const nextAuth = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      credentials: { email: { label: "Email" }, password: { label: "Password", type: "password" } },
      /**
       * There is one account: the demo owner. Signing in with it does not open a shared
       * business. It makes a fresh private copy of the seeded pharmacy and ties this session
       * to it, so two visitors never edit the same board.
       */
      async authorize(raw) {
        const parsed = Login.safeParse(raw);
        if (!parsed.success) return null;
        if (parsed.data.email !== DEMO_EMAIL || parsed.data.password !== DEMO_PASSWORD) return null;
        const business = await cloneDemoBusiness();
        return { id: business.id, name: "Demo owner", bizSlug: business.slug };
      },
    }),
  ],
});

export const { handlers, signIn, signOut } = nextAuth;

/**
 * The current owner session. Auth.js uses randomness and the request cookies, so this is
 * request-time work: `io()` keeps it out of the prerendered shell.
 */
export async function auth() {
  await io();
  return nextAuth.auth();
}

/** True when the signed-in owner belongs to this business. Every page and action calls this. */
export async function ownerOf(bizSlug: string): Promise<boolean> {
  const session = await auth();
  return Boolean(session?.user?.bizSlug) && session!.user.bizSlug === bizSlug;
}
