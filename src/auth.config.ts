import type { NextAuthConfig } from "next-auth";

declare module "next-auth" {
  interface User {
    bizSlug?: string;
  }
  interface Session {
    user: { id: string; name?: string | null; bizSlug: string };
  }
}

/**
 * Session settings and callbacks, kept free of database imports.
 * The session is an encrypted, http-only JWT cookie holding the owner's business.
 */
export const authConfig = {
  pages: { signIn: "/signin" },
  session: { strategy: "jwt", maxAge: 60 * 60 * 24 },
  trustHost: true,
  providers: [],
  callbacks: {
    jwt({ token, user }) {
      if (user?.bizSlug) token.bizSlug = user.bizSlug;
      return token;
    },
    session({ session, token }) {
      session.user.id = token.sub ?? "";
      session.user.bizSlug = typeof token.bizSlug === "string" ? token.bizSlug : "";
      return session;
    },
  },
} satisfies NextAuthConfig;
