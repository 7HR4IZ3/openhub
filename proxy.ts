import { convexAuthNextjsProxy, nextjsProxyRedirect } from "@/lib/convexAuth";

// Browsing is public. The proxy refreshes the session up front so Server
// Components see a current token, and keeps signed-out users off /compose.
export default convexAuthNextjsProxy(async (request, { isAuthenticated }) => {
  if (request.nextUrl.pathname === "/compose" && !(await isAuthenticated())) {
    const next = request.nextUrl.pathname + request.nextUrl.search;
    return nextjsProxyRedirect(request, `/signin?next=${encodeURIComponent(next)}`);
  }
});

export const config = {
  matcher: ["/((?!auth(?:/|$)|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|ico)$).*)"],
};
