import { fetchQuery } from "convex/nextjs";
import { api } from "@/convex/_generated/api";
import { RSS_ITEMS, rssNotFound, rssPostItems, rssResponse } from "@/lib/rss";

// Built on request: feeds read Convex as a signed-out visitor.
export const dynamic = "force-dynamic";

/** A person's newest posts, read as a signed-out visitor. */
export async function GET(request: Request, { params }: { params: Promise<{ login: string }> }) {
  const login = decodeURIComponent((await params).login);
  const origin = new URL(request.url).origin;
  const profile = await fetchQuery(api.users.profile, { login });
  if (profile === null) return rssNotFound();
  const page = await fetchQuery(api.posts.byAuthor, {
    authorId: profile.user._id,
    paginationOpts: { numItems: RSS_ITEMS, cursor: null },
  });
  const who = profile.user.name ? `${profile.user.name} (@${profile.user.login})` : `@${profile.user.login}`;
  return rssResponse({
    title: `${who} on OpenHub`,
    link: `${origin}/u/${profile.user.login}`,
    self: `${origin}/rss/u/${profile.user.login}`,
    description: profile.bio ?? `Posts by @${profile.user.login} on OpenHub.`,
    items: rssPostItems(page.page, origin),
  });
}
