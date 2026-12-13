import { fetchQuery } from "convex/nextjs";
import { api } from "@/convex/_generated/api";
import { RSS_ITEMS, rssNotFound, rssPostItems, rssResponse } from "@/lib/rss";
import { isValidRepoPart } from "@/lib/source";

// Built on request: feeds read Convex as a signed-out visitor.
export const dynamic = "force-dynamic";

/**
 * A repository's newest posts, read as a signed-out visitor. Only public
 * repositories ever have posts, so nothing here calls GitHub.
 */
export async function GET(request: Request, { params }: { params: Promise<{ owner: string; repo: string }> }) {
  const p = await params;
  const owner = decodeURIComponent(p.owner);
  const repo = decodeURIComponent(p.repo);
  if (!isValidRepoPart(owner) || !isValidRepoPart(repo)) return rssNotFound();
  const origin = new URL(request.url).origin;
  const page = await fetchQuery(api.posts.byRepo, {
    owner,
    repo,
    paginationOpts: { numItems: RSS_ITEMS, cursor: null },
  });
  return rssResponse({
    title: `${owner}/${repo} on OpenHub`,
    link: `${origin}/repos/${owner}/${repo}`,
    self: `${origin}/rss/r/${owner}/${repo}`,
    description: `Posts about ${owner}/${repo} on OpenHub.`,
    items: rssPostItems(page.page, origin),
  });
}
