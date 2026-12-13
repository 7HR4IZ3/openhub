import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { bucketOf, score } from "@/convex/ranking";
import { MAX_TAG_FOLLOWS } from "@/lib/source";
import { asUser, drain, makeUser, page, setup, type T } from "./helpers";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

async function items(t: T, ownerId: Id<"users">) {
  return await t.run((ctx) =>
    ctx.db
      .query("feedItems")
      .withIndex("by_owner", (q) => q.eq("ownerId", ownerId))
      .collect(),
  );
}

describe("following topics and languages", () => {
  it("refuses tags that aren't topics or languages, and more than the limit", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const as = asUser(t, ana);
    await expect(as.mutation(api.tags.follow, { tag: "rust" })).rejects.toThrow("isn't a topic or language");
    await expect(as.mutation(api.tags.follow, { tag: "t:Not Valid" })).rejects.toThrow("isn't a topic");
    await t.run(async (ctx) => {
      for (let i = 0; i < MAX_TAG_FOLLOWS; i++) await ctx.db.insert("tagFollows", { userId: ana, tag: `t:topic${i}` });
    });
    await expect(as.mutation(api.tags.follow, { tag: "t:rust" })).rejects.toThrow(`up to ${MAX_TAG_FOLLOWS}`);
    // Following one already followed is fine.
    await as.mutation(api.tags.follow, { tag: "t:topic3" });
  });

  it("counts followers and says whether the viewer follows", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const ben = await makeUser(t);
    await asUser(t, ana).mutation(api.tags.follow, { tag: "l:go" });
    await asUser(t, ben).mutation(api.tags.follow, { tag: "l:go" });
    await asUser(t, ben).mutation(api.tags.follow, { tag: "l:go" });
    expect(await asUser(t, ana).query(api.tags.followStatus, { tag: "l:go" })).toEqual({
      followerCount: 2,
      viewerFollows: true,
    });
    await asUser(t, ana).mutation(api.tags.unfollow, { tag: "l:go" });
    expect(await asUser(t, ana).query(api.tags.followStatus, { tag: "l:go" })).toEqual({
      followerCount: 1,
      viewerFollows: false,
    });
    const mine = await asUser(t, ben).query(api.tags.followed, { paginationOpts: page });
    expect(mine.page).toEqual(["l:go"]);
    expect((await t.query(api.tags.followed, { paginationOpts: page })).page).toEqual([]);
  });

  it("brings a post to a reader once, however many of its tags they follow", async () => {
    const t = setup();
    const ada = await makeUser(t, { login: "ada" });
    const bob = await makeUser(t, { login: "bob" });
    await asUser(t, bob).mutation(api.tags.follow, { tag: "t:rust" });
    await asUser(t, bob).mutation(api.tags.follow, { tag: "t:async" });
    await drain(t);
    await asUser(t, ada).mutation(api.posts.createText, { body: "Pinning futures #rust #async" });
    await drain(t);
    const rows = await items(t, bob);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ reason: "tag", tag: "t:async" });
    const feed = await asUser(t, bob).query(api.feeds.following, { paginationOpts: page });
    expect(feed.page[0]).toMatchObject({ reason: "tag", tag: "t:async", repo: null, actorLogin: null });
  });

  it("backfills on follow, and on unfollow keeps what another tag still brings", async () => {
    const t = setup();
    const ada = await makeUser(t, { login: "ada" });
    const bob = await makeUser(t, { login: "bob" });
    await asUser(t, ada).mutation(api.posts.createText, { body: "Both #rust #async" });
    await asUser(t, ada).mutation(api.posts.createText, { body: "Only #async" });
    await drain(t);
    const as = asUser(t, bob);
    await as.mutation(api.tags.follow, { tag: "t:async" });
    await drain(t);
    expect(await items(t, bob)).toHaveLength(2);
    await as.mutation(api.tags.follow, { tag: "t:rust" });
    await drain(t);
    expect(await items(t, bob)).toHaveLength(2);

    await as.mutation(api.tags.unfollow, { tag: "t:async" });
    await drain(t);
    const left = await items(t, bob);
    expect(left).toHaveLength(1);
    expect(left[0]).toMatchObject({ reason: "tag", tag: "t:rust" });

    await as.mutation(api.tags.unfollow, { tag: "t:rust" });
    await drain(t);
    expect(await items(t, bob)).toHaveLength(0);
  });

  it("keeps blocks out of the fan-out and mutes out of the feed", async () => {
    const t = setup();
    const ada = await makeUser(t, { login: "ada" });
    const bob = await makeUser(t, { login: "bob" });
    const cat = await makeUser(t, { login: "cat" });
    await asUser(t, bob).mutation(api.tags.follow, { tag: "t:rust" });
    await asUser(t, cat).mutation(api.tags.follow, { tag: "t:rust" });
    await asUser(t, bob).mutation(api.privacy.block, { userId: ada });
    await asUser(t, cat).mutation(api.privacy.muteUser, { userId: ada, muted: true });
    await drain(t);
    await asUser(t, ada).mutation(api.posts.createText, { body: "Hello #rust" });
    await drain(t);
    expect(await items(t, bob)).toHaveLength(0);
    expect(await items(t, cat)).toHaveLength(1);
    const feed = await asUser(t, cat).query(api.feeds.following, { paginationOpts: page });
    expect(feed.page).toHaveLength(0);
  });

  it("raises posts with a followed tag in For you", async () => {
    expect(score({ ...base, followsTag: true })).toBeCloseTo(score(base) * 1.3);
    const t = setup();
    const ada = await makeUser(t, { login: "ada" });
    const bob = await makeUser(t, { login: "bob" });
    const tagged = await asUser(t, ada).mutation(api.posts.createText, { body: "Tagged #zig" });
    vi.advanceTimersByTime(60_000);
    const plain = await asUser(t, ada).mutation(api.posts.createText, { body: "Not tagged" });
    const bucket = bucketOf(Date.now());
    const before = await asUser(t, bob).query(api.feeds.forYou, { bucket, limit: 10 });
    expect(before.posts.map((p) => p._id)).toEqual([plain, tagged]);
    await asUser(t, bob).mutation(api.tags.follow, { tag: "t:zig" });
    const after = await asUser(t, bob).query(api.feeds.forYou, { bucket, limit: 10 });
    expect(after.posts.map((p) => p._id)).toEqual([tagged, plain]);
  });
});

const base = {
  reactions: 2,
  replies: 1,
  reposts: 0,
  quotes: 0,
  bookmarks: 0,
  ageHours: 3,
  followsAuthor: false,
  followsRepo: false,
  engaged: false,
};
