import type { PostView } from "@/convex/model";
import { ORIGINAL_LABEL } from "./source";

/*
 * RSS 2.0 feeds of public posts: a person's, a topic's and a repository's
 * newest 30. Built from post views read as a signed-out visitor, so held
 * and private-to-the-author content never reaches them; removed posts and
 * anything still marked held are dropped here as well.
 */

export const RSS_ITEMS = 30;

export type RssItem = { title: string; link: string; description: string; date: number; guid: string };

export type RssFeed = {
  title: string;
  /** The page the feed follows. */
  link: string;
  /** The feed's own URL. */
  self: string;
  description: string;
  items: RssItem[];
};

/** Whether XML 1.0 allows a character: tab, newline, return, and everything printable. */
function xmlAllowed(ch: string): boolean {
  const c = ch.codePointAt(0)!;
  return c === 0x9 || c === 0xa || c === 0xd || (c >= 0x20 && c !== 0xfffe && c !== 0xffff);
}

function escapeXml(text: string): string {
  return Array.from(text)
    .filter(xmlAllowed)
    .join("")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** A one-line summary of a post: its first line, shortened. */
function headline(text: string, max = 90): string {
  const line =
    text
      .split("\n")
      .find((l) => l.trim().length > 0)
      ?.trim() ?? "";
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line;
}

/** Feed items for posts everyone can see; removed and held posts never appear. */
export function rssPostItems(posts: PostView[], origin: string): RssItem[] {
  return posts
    .filter((p) => !p.removed && !p.held && p.author !== null)
    .slice(0, RSS_ITEMS)
    .map((p) => {
      const link = `${origin}/posts/${p._id}`;
      const about = p.sources[0]
        ? `${p.sources[0].owner}/${p.sources[0].repo}`
        : p.diff
          ? `${p.diff.owner}/${p.diff.repo}`
          : null;
      const code = p.sources.map((s) => `${s.owner}/${s.repo} · ${s.path}:${s.startLine}-${s.endLine}`);
      if (p.original) code.push(`${p.original.title ?? "Untitled"} · ${ORIGINAL_LABEL}`);
      if (p.diff)
        code.push(`${p.diff.owner}/${p.diff.repo} · ${p.diff.path} (+${p.diff.additions} −${p.diff.deletions})`);
      return {
        title: `@${p.author!.login}${about ? ` on ${about}` : ""}: ${headline(p.body)}`,
        link,
        description: [p.body, ...code].join("\n\n"),
        date: p.createdAt,
        guid: link,
      };
    });
}

export function rssXml(feed: RssFeed): string {
  const items = feed.items
    .map(
      (i) => `    <item>
      <title>${escapeXml(i.title)}</title>
      <link>${escapeXml(i.link)}</link>
      <guid isPermaLink="true">${escapeXml(i.guid)}</guid>
      <pubDate>${new Date(i.date).toUTCString()}</pubDate>
      <description>${escapeXml(i.description)}</description>
    </item>`,
    )
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeXml(feed.title)}</title>
    <link>${escapeXml(feed.link)}</link>
    <description>${escapeXml(feed.description)}</description>
    <atom:link href="${escapeXml(feed.self)}" rel="self" type="application/rss+xml" />
${items}
  </channel>
</rss>
`;
}

export function rssResponse(feed: RssFeed): Response {
  return new Response(rssXml(feed), {
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
      // Readers poll; ten minutes at the edge is fresh enough.
      "Cache-Control": "public, max-age=0, s-maxage=600, stale-while-revalidate=3600",
    },
  });
}

export function rssNotFound(): Response {
  return new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
