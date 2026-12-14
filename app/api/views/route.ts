import { createHash } from "node:crypto";
import { fetchMutation } from "convex/nextjs";
import { api } from "@/convex/_generated/api";
import { convexAuthNextjsAccessToken } from "@/lib/convexAuth";
import { viewBatch } from "@/lib/views";

/**
 * Posts a page saw (F25), sent in batches by `components/posts/view-tracking.ts`.
 * Signed in, the batch is counted as the reader; signed out, it is counted
 * against a hash of the reader's address, which is all Convex sees of it.
 * Always answers 204: a reader learns nothing from it.
 */
export async function POST(request: Request) {
  const done = new Response(null, { status: 204 });
  // Only this site's pages send views.
  const origin = request.headers.get("origin");
  if (origin && !URL.canParse(origin)) return done;
  if (origin && new URL(origin).host !== new URL(request.url).host) return done;
  let ids: string[];
  try {
    ids = viewBatch(((await request.json()) as { ids?: unknown }).ids);
  } catch {
    return done;
  }
  if (ids.length === 0) return done;
  try {
    const token = await convexAuthNextjsAccessToken().catch(() => null);
    if (token) {
      await fetchMutation(api.views.record, { ids }, { token });
      return done;
    }
    const secret = process.env.OPENHUB_SERVER_SECRET;
    if (!secret) return done;
    const address =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
    const visitor = createHash("sha256").update(`${secret}:${address}`).digest("hex").slice(0, 32);
    await fetchMutation(api.views.recordAnonymous, { secret, visitor, ids });
  } catch {
    // Views are best effort.
  }
  return done;
}
