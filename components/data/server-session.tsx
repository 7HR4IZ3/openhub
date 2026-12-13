import { fetchQuery } from "convex/nextjs";
import type { ReactNode } from "react";
import { api } from "@/convex/_generated/api";
import { convexAuthNextjsAccessToken } from "@/lib/convexAuth";
import { SessionProvider, type SessionViewer } from "./session";

/**
 * Tells client views who is reading before the browser has checked the
 * session, so signed-in and signed-out pages render complete on the server
 * instead of as placeholders. If the check fails, views wait as before.
 */
export async function ServerSession({ children }: { children: ReactNode }) {
  let viewer: SessionViewer | undefined;
  try {
    const token = await convexAuthNextjsAccessToken();
    viewer = token ? await fetchQuery(api.users.viewer, {}, { token }) : null;
  } catch {
    viewer = undefined;
  }
  if (viewer === undefined) return children;
  return <SessionProvider viewer={viewer}>{children}</SessionProvider>;
}
