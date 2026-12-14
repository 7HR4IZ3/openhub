import { NextResponse } from "next/server";
import { convexAuthNextjsProxy, nextjsProxyRedirect } from "@/lib/convexAuth";
import { BROWSE_COOKIE, BROWSE_COOKIE_AGE, homeRoute } from "@/lib/landing";

// Browsing is public. The proxy refreshes the session up front so Server
// Components see a current token, and keeps signed-out users off the pages
// that only make sense with an account.
const SIGNED_IN_ONLY = [
  "/compose",
  "/compose/drafts",
  "/bookmarks",
  "/snippets",
  "/notifications",
  "/settings/privacy",
  "/settings/profile",
  "/settings/alerts",
  "/admin/reports",
];
/** Whole sections that are yours alone, such as a saved snippet's changes. */
const SIGNED_IN_PREFIXES = ["/snippets/", "/digest/"];

export default convexAuthNextjsProxy(async (request, { isAuthenticated }) => {
  const path = request.nextUrl.pathname;
  // Signed-out visitors meet the landing page at `/` until they choose to
  // browse (`/?browse`), which a cookie remembers. The address stays `/`.
  const home = homeRoute({
    path,
    browse: request.nextUrl.searchParams.has("browse"),
    hasCookie: request.cookies.has(BROWSE_COOKIE),
  });
  if (home === "remember") {
    const response = nextjsProxyRedirect(request, "/");
    response.cookies.set(BROWSE_COOKIE, "1", { maxAge: BROWSE_COOKIE_AGE, path: "/", sameSite: "lax" });
    return response;
  }
  if (home === "check" && !(await isAuthenticated())) {
    return NextResponse.rewrite(new URL("/welcome", request.url));
  }
  const signedInOnly = SIGNED_IN_ONLY.includes(path) || SIGNED_IN_PREFIXES.some((p) => path.startsWith(p));
  if (signedInOnly && !(await isAuthenticated())) {
    const next = request.nextUrl.pathname + request.nextUrl.search;
    return nextjsProxyRedirect(request, `/signin?next=${encodeURIComponent(next)}`);
  }
});

export const config = {
  matcher: [
    "/((?!auth(?:/|$)|_next/static|_next/image|favicon.ico|manifest.webmanifest|.*\\.(?:svg|png|jpg|webp|ico)$).*)",
  ],
};
