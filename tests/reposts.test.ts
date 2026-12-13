import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { repoKey } from "@/lib/source";
import { asUser, drain, getPost, makePost, makeUser, page, setup, type T } from "./helpers";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

async function feedOf(t: T, ownerId: Id<"users">) {
  return (await asUser(t, ownerId).query(api.feeds.following, { paginationOpts: page })).page;
}

async function feedRows(t: T, ownerId: Id<"users">) {
  return await t.run((ctx) =>
    ctx.db
      .query("feedItems")
      .withIndex("by_owner", (q) => q.eq("ownerId", ownerId))
      .collect(),
  );
}

async function notificationsOf(t: T, userId: Id<"users">) {
  return (await asUser(t, userId).query(api.notifications.list, { mentions: false, paginationOpts: page })).page;
}

async function follow(t: T, followerId: Id<"users">, followeeId: Id<"users">) {
  await t.run((ctx) => ctx.db.insert("follows", { followerId, followeeId }));
}

describe("reposts", () => {
  it("counts once per person, notifies the author and undoes cleanly", async () => {
    const t = setup();
    const ada = await makeUser(t, { login: "ada" });
    const bob = await makeUser(t, { login: "bob" });
    const postId = await makePost(t, ada);

    const as = asUser(t, bob);
    expect(await as.mutation(api.social.setRepost, { postId, reposted: true })).toBe(true);
    expect(await as.mutation(api.social.setRepost, { postId, reposted: true })).toBe(true);
    await drain(t);
    expect((await getPost(t, postId))?.repostCount).toBe(1);
    expect((await as.query(api.posts.get, { postId }))).toMatchObject({ repostCount: 1, viewerReposted: true });
    expect((await asUser(t, ada).query(api.posts.get, { postId }))?.viewerReposted).toBe(false);

    const notes = await notificationsOf(t, ada);
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ kind: "repost", count: 1, post: { _id: postId } });

    expect(await as.mutation(api.social.setRepost, { postId, reposted: false })).toBe(false);
    expect(await as.mutation(api.social.setRepost, { postId, reposted: false })).toBe(false);
    await drain(t);
    expect((await getPost(t, postId))?.repostCount).toBe(0);
    expect((await as.query(api.posts.get, { postId }))?.viewerReposted).toBe(false);
  });

  it("doesn't notify you about your own repost", async () => {
    const t = setup();
    const ada = await makeUser(t);
    const postId = await makePost(t, ada);
    await asUser(t, ada).mutation(api.social.setRepost, { postId, reposted: true });
    await drain(t);
    expect(await notificationsOf(t, ada)).toEqual([]);
    expect((await getPost(t, postId))?.repostCount).toBe(1);
  });

  it("allows replies but not removed posts, and needs an active account", async () => {
    const t = setup();
    const ada = await makeUser(t);
    const bob = await makeUser(t);
    const top = await makePost(t, ada);
    const reply = await makePost(t, ada, { isReply: true, replyToId: top, rootId: top });
    const gone = await makePost(t, ada, { removedAt: Date.now(), removedReason: "author" });

    await asUser(t, bob).mutation(api.social.setRepost, { postId: reply, reposted: true });
    expect((await getPost(t, reply))?.repostCount).toBe(1);
    await expect(asUser(t, bob).mutation(api.social.setRepost, { postId: gone, reposted: true })).rejects.toThrow(
      /isn't available/,
    );
    await expect(t.mutation(api.social.setRepost, { postId: top, reposted: true })).rejects.toThrow(/Sign in/);

    // A suspended account can't repost, but can still undo a repost.
    await t.run((ctx) => ctx.db.patch(bob, { suspendedAt: Date.now() }));
    await expect(asUser(t, bob).mutation(api.social.setRepost, { postId: top, reposted: true })).rejects.toThrow(
      /suspended/,
    );
    await asUser(t, bob).mutation(api.social.setRepost, { postId: reply, reposted: false });
    expect((await getPost(t, reply))?.repostCount).toBe(0);
  });

  it("refuses posts whose author the reposter can't see", async () => {
    const t = setup();
    const ada = await makeUser(t, { suspendedAt: Date.now() });
    const bob = await makeUser(t);
    const postId = await makePost(t, ada);
    await expect(asUser(t, bob).mutation(api.social.setRepost, { postId, reposted: true })).rejects.toThrow(
      /isn't available/,
    );
  });

  it("fans out to the reposter's followers with the reposter as context", async () => {
    const t = setup();
    const ada = await makeUser(t, { login: "ada" });
    const bob = await makeUser(t, { login: "bob" });
    const cat = await makeUser(t, { login: "cat" });
    await follow(t, cat, bob);
    const postId = await makePost(t, ada, { body: "worth reading" });

    vi.advanceTimersByTime(60_000);
    await asUser(t, bob).mutation(api.social.setRepost, { postId, reposted: true });
    await drain(t);

    const feed = await feedOf(t, cat);
    expect(feed).toHaveLength(1);
    expect(feed[0]).toMatchObject({ reason: "repost", actorLogin: "bob", repo: null });
    expect(feed[0]?.post.body).toBe("worth reading");
    // In the reposter's own feed too, at the time of the repost.
    const own = await feedRows(t, bob);
    expect(own).toHaveLength(1);
    expect(own[0]).toMatchObject({ reason: "repost", actorId: bob });
    expect(own[0]!.at).toBeGreaterThan((await getPost(t, postId))!._creationTime);

    await asUser(t, bob).mutation(api.social.setRepost, { postId, reposted: false });
    await drain(t);
    expect(await feedRows(t, cat)).toEqual([]);
    expect(await feedRows(t, bob)).toEqual([]);
  });

  it("fans out to followers in batches, and a reposted reply shows in the feed", async () => {
    const t = setup();
    const ada = await makeUser(t);
    const bob = await makeUser(t, { login: "bob" });
    const fans = await t.run(async (ctx) => {
      const ids: Id<"users">[] = [];
      for (let i = 0; i < 250; i++) {
        const id = await ctx.db.insert("users", { githubId: `fan${i}`, login: `fan${i}`, name: null, avatarUrl: null });
        await ctx.db.insert("follows", { followerId: id, followeeId: bob });
        ids.push(id);
      }
      return ids;
    });
    const top = await makePost(t, ada);
    const reply = await makePost(t, ada, { body: "a reply", isReply: true, replyToId: top, rootId: top });

    await asUser(t, bob).mutation(api.social.setRepost, { postId: reply, reposted: true });
    await drain(t);
    for (const fan of [fans[0]!, fans[249]!]) {
      const feed = await feedOf(t, fan);
      expect(feed.map((e) => [e.post.body, e.reason, e.actorLogin])).toEqual([["a reply", "repost", "bob"]]);
    }

    await asUser(t, bob).mutation(api.social.setRepost, { postId: reply, reposted: false });
    await drain(t);
    const left = await t.run(async (ctx) => (await ctx.db.query("feedItems").collect()).length);
    expect(left).toBe(0);
  });

  it("doesn't repeat a post a reader already has, and keeps it when the repost is undone", async () => {
    const t = setup();
    const ada = await makeUser(t);
    const bob = await makeUser(t);
    const cat = await makeUser(t);
    const dan = await makeUser(t);
    const key = repoKey("acme", "lib");
    await follow(t, cat, ada);
    await follow(t, cat, bob);
    await follow(t, dan, bob);
    const postId = await makePost(t, ada, { repoKey: key });
    await t.mutation(internal.fanout.fanOutPost, { postId });
    await drain(t);
    // Dan follows the repository after the post went out (no backfill here): only the repost reaches him.
    await t.run((ctx) => ctx.db.insert("repoFollows", { userId: dan, repoKey: key }));
    await asUser(t, bob).mutation(api.social.setRepost, { postId, reposted: true });
    await drain(t);
    expect((await feedRows(t, cat)).map((r) => r.reason)).toEqual(["author"]);
    expect((await feedRows(t, dan)).map((r) => r.reason)).toEqual(["repost"]);

    await asUser(t, bob).mutation(api.social.setRepost, { postId, reposted: false });
    await drain(t);
    expect((await feedRows(t, cat)).map((r) => r.reason)).toEqual(["author"]);
    const danRows = await feedRows(t, dan);
    expect(danRows).toMatchObject([{ reason: "repo", repoKey: key, actorId: null }]);
    expect(danRows[0]!.at).toBe((await getPost(t, postId))!._creationTime);
  });

  it("stops a fan-out whose repost was undone, and removes reposts with a deleted post", async () => {
    const t = setup();
    const ada = await makeUser(t);
    const bob = await makeUser(t);
    const cat = await makeUser(t);
    await follow(t, cat, bob);
    const postId = await makePost(t, ada);

    await t.mutation(internal.fanout.fanOutRepost, { postId, actorId: bob, at: Date.now() });
    expect(await feedRows(t, cat)).toEqual([]);

    await asUser(t, bob).mutation(api.social.setRepost, { postId, reposted: true });
    await drain(t);
    await asUser(t, ada).mutation(api.posts.remove, { postId });
    await drain(t);
    const left = await t.run(async (ctx) => ({
      reposts: (await ctx.db.query("reposts").collect()).length,
      feedItems: (await ctx.db.query("feedItems").collect()).length,
    }));
    expect(left).toEqual({ reposts: 0, feedItems: 0 });
  });
});

describe("quote posts", () => {
  it("stores the quote, counts it, notifies and lists it", async () => {
    const t = setup();
    const ada = await makeUser(t, { login: "ada" });
    const bob = await makeUser(t, { login: "bob" });
    const postId = await makePost(t, ada, { body: "original" });

    const quoteId = await asUser(t, bob).mutation(api.posts.createText, { body: "so true", quoteOfId: postId });
    await drain(t);
    expect((await getPost(t, quoteId))?.quoteOfId).toBe(postId);
    expect((await getPost(t, postId))?.quoteCount).toBe(1);

    const view = await t.query(api.posts.get, { postId: quoteId });
    expect(view?.quoted).toMatchObject({ available: true, _id: postId, body: "original", author: { login: "ada" } });
    expect((await t.query(api.posts.get, { postId }))?.quoteCount).toBe(1);

    const quotes = await t.query(api.posts.quotes, { postId, paginationOpts: page });
    expect(quotes.page.map((p) => p.body)).toEqual(["so true"]);

    const notes = await notificationsOf(t, ada);
    expect(notes).toMatchObject([{ kind: "quote", post: { _id: postId } }]);

    await asUser(t, bob).mutation(api.posts.remove, { postId: quoteId });
    await drain(t);
    expect((await getPost(t, postId))?.quoteCount).toBe(0);
    expect((await t.query(api.posts.quotes, { postId, paginationOpts: page })).page).toEqual([]);
  });

  it("notifies a quoted author who is also mentioned once", async () => {
    const t = setup();
    const ada = await makeUser(t, { login: "ada" });
    const bob = await makeUser(t);
    const postId = await makePost(t, ada);
    await asUser(t, bob).mutation(api.posts.createText, { body: "look @ada", quoteOfId: postId });
    expect((await notificationsOf(t, ada)).map((n) => n.kind)).toEqual(["quote"]);
  });

  it("refuses to quote removed or invisible posts", async () => {
    const t = setup();
    const ada = await makeUser(t);
    const hidden = await makeUser(t, { suspendedAt: Date.now() });
    const bob = await makeUser(t);
    const gone = await makePost(t, ada, { removedAt: Date.now(), removedReason: "moderator" });
    const invisible = await makePost(t, hidden);
    for (const quoteOfId of [gone, invisible]) {
      await expect(asUser(t, bob).mutation(api.posts.createText, { body: "hm", quoteOfId })).rejects.toThrow(
        /isn't available to quote/,
      );
    }
  });

  it("shows a quote of a removed or hidden post as unavailable", async () => {
    const t = setup();
    const ada = await makeUser(t);
    const bob = await makeUser(t);
    const postId = await makePost(t, ada);
    const quoteId = await asUser(t, bob).mutation(api.posts.createText, { body: "quoting", quoteOfId: postId });

    await t.run((ctx) => ctx.db.patch(postId, { removedAt: Date.now(), removedReason: "moderator" }));
    expect((await t.query(api.posts.get, { postId: quoteId }))?.quoted).toEqual({ available: false });

    await t.run((ctx) => ctx.db.patch(postId, { removedAt: null, removedReason: null }));
    await t.run((ctx) => ctx.db.patch(ada, { suspendedAt: Date.now() }));
    expect((await t.query(api.posts.get, { postId: quoteId }))?.quoted).toEqual({ available: false });
    // The quoted author still sees their own post in it.
    expect((await asUser(t, ada).query(api.posts.get, { postId: quoteId }))?.quoted?.available).toBe(true);

    await t.run((ctx) => ctx.db.delete(postId));
    expect((await t.query(api.posts.get, { postId: quoteId }))?.quoted).toEqual({ available: false });
  });

  it("leaves ordinary posts without a quote", async () => {
    const t = setup();
    const ada = await makeUser(t);
    const postId = await asUser(t, ada).mutation(api.posts.createText, { body: "plain" });
    expect((await t.query(api.posts.get, { postId }))).toMatchObject({ quoted: null, repostCount: 0, quoteCount: 0 });
  });
});
