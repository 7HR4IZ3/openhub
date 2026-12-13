import { describe, expect, it } from "vitest";
import { api } from "@/convex/_generated/api";
import type { PostView } from "@/convex/model";
import { cardText } from "@/lib/og";
import { rssPostItems, rssResponse, rssXml } from "@/lib/rss";
import { makePost, makeUser, setup } from "./helpers";

const ORIGIN = "https://openhub.example";
const page = { numItems: 30, cursor: null };

describe("feeds and share cards", () => {
  it("never include held or removed posts", async () => {
    const t = setup();
    const ana = await makeUser(t, { login: "ana" });
    const shown = await makePost(t, ana, { body: "Public & <fine>", createdAt: 3 });
    const held = await makePost(t, ana, { body: "Waiting for review", heldAt: 1, createdAt: 2 });
    const removed = await makePost(t, ana, {
      body: "Taken down",
      removedAt: 1,
      removedReason: "moderator",
      createdAt: 1,
    });

    // What the feed routes read: a signed-out visitor's view.
    const list = await t.query(api.posts.byAuthor, { authorId: ana, paginationOpts: page });
    const items = rssPostItems(list.page, ORIGIN);
    expect(items.map((i) => i.link)).toEqual([`${ORIGIN}/posts/${shown}`]);
    expect(items[0]!.title).toBe("@ana: Public & <fine>");

    // Even if a view slipped through, the builder drops it.
    const [view] = list.page;
    const forced = rssPostItems(
      [
        view!,
        { ...view!, _id: held, held: true } as PostView,
        { ...view!, _id: removed, removed: "moderator" } as PostView,
      ],
      ORIGIN,
    );
    expect(forced).toHaveLength(1);

    // What the share card reads: nothing for a held post, a tombstone for a removed one.
    expect(await t.query(api.posts.get, { postId: held })).toBeNull();
    const tomb = await t.query(api.posts.get, { postId: removed });
    expect(tomb === null || tomb.removed !== null).toBe(true);
  });

  it("answers with escaped RSS 2.0", async () => {
    const xml = rssXml({
      title: "@ana on OpenHub",
      link: `${ORIGIN}/u/ana`,
      self: `${ORIGIN}/rss/u/ana`,
      description: "Tabs & spaces",
      items: [
        { title: "a <b> & c", link: `${ORIGIN}/posts/1`, description: "x\u0000y", date: 0, guid: `${ORIGIN}/posts/1` },
      ],
    });
    expect(xml).toContain('<rss version="2.0"');
    expect(xml).toContain("<title>a &lt;b&gt; &amp; c</title>");
    expect(xml).toContain("<description>xy</description>");
    expect(xml).toContain("<pubDate>Thu, 01 Jan 1970 00:00:00 GMT</pubDate>");

    const res = rssResponse({ title: "t", link: ORIGIN, self: ORIGIN, description: "d", items: [] });
    expect(res.headers.get("Content-Type")).toBe("application/rss+xml; charset=utf-8");
    expect(await res.text()).toContain("<channel>");
  });

  it("turns markdown into plain card text", () => {
    expect(cardText("**Bold** and `code` with [a link](https://x.y)\n\n```js\nskip()\n```", 100)).toBe(
      "Bold and code with a link",
    );
    expect(cardText("a".repeat(50), 10)).toBe(`${"a".repeat(9)}…`);
  });
});
