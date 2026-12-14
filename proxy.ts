import { convexAuthNextjsProxy, nextjsProxyRedirect } from "@/lib/convexAuth";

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
  const signedInOnly = SIGNED_IN_ONLY.includes(path) || SIGNED_IN_PREFIXES.some((p) => path.startsWith(p));
  if (signedInOnly && !(await isAuthenticated())) {
    const next = request.nextUrl.pathname + request.nextUrl.search;
    return nextjsProxyRedirect(request, `/signin?next=${encodeURIComponent(next)}`);
  }
});

export const config = {
  matcher: ["/((?!auth(?:/|$)|_next/static|_next/image|favicon.ico|manifest.webmanifest|.*\\.(?:svg|png|jpg|ico)$).*)"],
};
