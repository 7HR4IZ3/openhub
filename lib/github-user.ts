import "server-only";
import { fetchAction } from "convex/nextjs";
import { cache } from "react";
import { api } from "@/convex/_generated/api";
import { convexAuthNextjsAccessToken } from "@/lib/convexAuth";

/*
 * The signed-in person's own GitHub token, for the Next.js server's GitHub
 * calls on their behalf (`lib/github-fallback.ts`). Convex hands it over only
 * with OPENHUB_SERVER_SECRET; it is never put in a page or sent to a browser.
 */

async function session(): Promise<{ secret: string; token: string } | null> {
  const secret = process.env.OPENHUB_SERVER_SECRET;
  if (!secret) return null;
  try {
    const token = await convexAuthNextjsAccessToken();
    return token ? { secret, token } : null;
  } catch {
    return null;
  }
}

/** Looked up at most once per request. */
export const userGithubToken = cache(async (): Promise<string | null> => {
  const s = await session();
  if (!s) return null;
  try {
    return await fetchAction(api.githubTokens.forServer, { secret: s.secret }, { token: s.token });
  } catch {
    return null;
  }
});

/** GitHub rejected the person's token (they revoked the app): forget it. */
export async function dropUserGithubToken(): Promise<void> {
  const s = await session();
  if (!s) return;
  await fetchAction(api.githubTokens.dropForServer, { secret: s.secret }, { token: s.token }).catch(() => null);
}
