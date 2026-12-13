import { fetchQuery } from "convex/nextjs";
import { api } from "@/convex/_generated/api";
import { RSS_ITEMS, rssNotFound, rssPostItems, rssResponse } from "@/lib/rss";
import { isValidTopic, topicTag } from "@/lib/source";

// Built on request: feeds read Convex as a signed-out visitor.
export const dynamic = "force-dynamic";

/** A topic's newest posts, read as a signed-out visitor. */
export async function GET(request: Request, { params }: { params: Promise<{ topic: string }> }) {
  const topic = decodeURIComponent((await params).topic).toLowerCase();
  if (!isValidTopic(topic)) return rssNotFound();
  const origin = new URL(request.url).origin;
  const page = await fetchQuery(api.tags.posts, {
    tag: topicTag(topic),
    paginationOpts: { numItems: RSS_ITEMS, cursor: null },
  });
  return rssResponse({
    title: `#${topic} on OpenHub`,
    link: `${origin}/t/${topic}`,
    self: `${origin}/rss/t/${topic}`,
    description: `Posts about ${topic} on OpenHub.`,
    items: rssPostItems(page.page, origin),
  });
}
