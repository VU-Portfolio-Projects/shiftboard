import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import { authConfig } from "./auth.config";

const { auth } = NextAuth(authConfig);

/**
 * Owner pages live under /b. No session: go to sign-in. A session for a different business:
 * go to your own. Staff links (/s/...) and the landing page never pass through here.
 */
export const proxy = auth((request) => {
  const { pathname, search } = request.nextUrl;
  const slug = request.auth?.user?.bizSlug;
  if (!slug) {
    const url = new URL("/signin", request.nextUrl);
    url.searchParams.set("next", pathname + search);
    return NextResponse.redirect(url);
  }
  const requested = pathname.split("/")[2];
  if (requested && requested !== slug) {
    return NextResponse.redirect(new URL("/b", request.nextUrl));
  }
  return NextResponse.next();
});

export const config = { matcher: ["/b", "/b/:path*"] };
