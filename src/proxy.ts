import { getToken } from "next-auth/jwt";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Owner pages live under /b. No session: go to sign-in. A session for a different business:
 * go to your own. Staff links (/s/...) and the landing page never pass through here.
 *
 * The session JWT is only read here, never refreshed. Auth.js's own `auth()` wrapper re-issues
 * the cookie on every request it sees, and because Server Actions POST to /b/... that re-issued
 * cookie overwrote the deletion sent by the sign-out action.
 */
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const secureCookie = request.cookies.has("__Secure-authjs.session-token");
  const token = await getToken({ req: request, secret: process.env.AUTH_SECRET, secureCookie });
  const slug = typeof token?.bizSlug === "string" ? token.bizSlug : null;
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
}

export const config = { matcher: ["/b", "/b/:path*"] };
