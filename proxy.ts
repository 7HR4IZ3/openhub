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
  "/admin/reports",
];

export default convexAuthNextjsProxy(async (request, { isAuthenticated }) => {
  if (SIGNED_IN_ONLY.includes(request.nextUrl.pathname) && !(await isAuthenticated())) {
    const next = request.nextUrl.pathname + request.nextUrl.search;
    return nextjsProxyRedirect(request, `/signin?next=${encodeURIComponent(next)}`);
  }
});

export const config = {
  matcher: ["/((?!auth(?:/|$)|_next/static|_next/image|favicon.ico|manifest.webmanifest|.*\\.(?:svg|png|jpg|ico)$).*)"],
};
