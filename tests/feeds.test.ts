import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { bucketOf, score } from "@/convex/ranking";
import { repoKey } from "@/lib/source";
import { asUser, drain, makePost, makeUser, page, setup, type T } from "./helpers";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const HOUR = 60 * 60 * 1000;

async function followersOf(t: T, followeeId: Id<"users">, n: number) {
  return await t.run(async (ctx) => {
    const ids: Id<"users">[] = [];
    for (let i = 0; i < n; i++) {
      const id = await ctx.db.insert("users", {
        githubId: `f${followeeId}-${i}`,
        login: `fan${i}`,
        name: null,
        avatarUrl: null,
        role: "user",
        suspendedAt: null,
      });
      await ctx.db.insert("follows", { followerId: id, followeeId });
      ids.push(id);
    }
    return ids;
  });
}

async function feedCount(t: T, ownerId: Id<"users">) {
  return await t.run(
    async (ctx) =>
      (
        await ctx.db
          .query("feedItems")
          .withIndex("by_owner", (q) => q.eq("ownerId", ownerId))
          .collect()
      ).length,
  );
}

describe("following feed", () => {
  it("fans a post out to 450 followers in batches, once each", async () => {
    const t = setup();
    const ada = await makeUser(t, { login: "ada" });
    const fans = await followersOf(t, ada, 450);

    await asUser(t, ada).mutation(api.posts.createText, { body: "hello" });
    await drain(t);

    const total = await t.run(async (ctx) => (await ctx.db.query("feedItems").collect()).length);
    expect(total).toBe(451); // 450 followers and Ada herself
    for (const fan of [fans[0]!, fans[199]!, fans[200]!, fans[449]!]) {
      expect(await feedCount(t, fan)).toBe(1);
    }

    const feed = await asUser(t, fans[300]!).query(api.feeds.following, { paginationOpts: page });
    expect(feed.page).toHaveLength(1);
    expect(feed.page[0]).toMatchObject({ reason: "author", actorLogin: null, repo: null });
    expect(feed.page[0]?.post.body).toBe("hello");
  });

  it("does not repeat a post that reaches a reader by person and by repository", async () => {
    const t = setup();
    const ada = await makeUser(t, { login: "ada" });
    const bob = await makeUser(t, { login: "bob" });
    const key = repoKey("acme", "lib");
    await t.run(async (ctx) => {
      await ctx.db.insert("follows", { followerId: bob, followeeId: ada });
      await ctx.db.insert("repoFollows", { userId: bob, repoKey: key });
    });
    const postId = await makePost(t, ada, { repoKey: key });
    await t.mutation(internal.fanout.fanOutPost, { postId });
    await drain(t);
    expect(await feedCount(t, bob)).toBe(1);
  });

  it("delivers repository posts with the repository as context", async () => {
    const t = setup();
    const ada = await makeUser(t, { login: "ada" });
    const bob = await makeUser(t, { login: "bob" });
    const key = repoKey("Acme", "Lib");
    await t.run((ctx) => ctx.db.insert("repoFollows", { userId: bob, repoKey: key }));
    const postId = await makePost(t, ada, {
      repoKey: key,
      sources: [
        {
          kind: "lines",
          provider: "github",
          owner: "Acme",
          repo: "Lib",
          ref: "main",
          commitSha: "a".repeat(40),
          path: "src/index.ts",
          startLine: 1,
          endLine: 2,
          language: "typescript",
          code: "x\ny",
          license: null,
        },
      ],
    });
    await t.mutation(internal.fanout.fanOutPost, { postId });
    await drain(t);
    const feed = await asUser(t, bob).query(api.feeds.following, { paginationOpts: page });
    expect(feed.page[0]).toMatchObject({ reason: "repo", repo: "Acme/Lib" });
  });

  it("backfills on follow and cleans up on unfollow", async () => {
    const t = setup();
    const ada = await makeUser(t, { login: "ada" });
    const bob = await makeUser(t, { login: "bob" });
    await makePost(t, ada, { body: "one" });
    await makePost(t, ada, { body: "two" });
    await makePost(t, ada, { body: "reply", isReply: true });

    await asUser(t, bob).mutation(api.social.follow, { userId: ada });
    await drain(t);
    const feed = await asUser(t, bob).query(api.feeds.following, { paginationOpts: page });
    expect(feed.page.map((e) => e.post.body)).toEqual(["two", "one"]);

    await asUser(t, bob).mutation(api.social.unfollow, { userId: ada });
    await drain(t);
    expect(await feedCount(t, bob)).toBe(0);
  });

  it("hides removed posts and requires sign-in", async () => {
    const t = setup();
    const ada = await makeUser(t);
    const bob = await makeUser(t);
    const postId = await makePost(t, ada);
    await t.run((ctx) =>
      ctx.db.insert("feedItems", {
        ownerId: bob,
        postId,
        reason: "author",
        actorId: ada,
        repoKey: null,
        at: Date.now(),
      }),
    );
    await t.run((ctx) => ctx.db.patch(postId, { removedAt: Date.now(), removedReason: "moderator" }));
    expect((await asUser(t, bob).query(api.feeds.following, { paginationOpts: page })).page).toEqual([]);
    await expect(t.query(api.feeds.following, { paginationOpts: page })).rejects.toThrow(/Sign in/);
  });

  it("prunes items older than 60 days", async () => {
    const t = setup();
    const ada = await makeUser(t);
    const postId = await makePost(t, ada);
    await t.run((ctx) =>
      ctx.db.insert("feedItems", { ownerId: ada, postId, reason: "author", actorId: ada, repoKey: null, at: 0 }),
    );
    vi.advanceTimersByTime(61 * 24 * HOUR);
    await t.mutation(internal.fanout.prune, {});
    expect(await feedCount(t, ada)).toBe(0);
  });
});

describe("repository follows", () => {
  it("counts followers and is idempotent", async () => {
    const t = setup();
    const ada = await makeUser(t);
    const args = { userId: ada, repoKey: repoKey("acme", "lib"), owner: "acme", repo: "lib" };
    await t.mutation(internal.repos.insertFollow, args);
    await t.mutation(internal.repos.insertFollow, args);
    await drain(t);
    expect(await asUser(t, ada).query(api.repos.status, { owner: "ACME", repo: "lib" })).toEqual({
      followerCount: 1,
      viewerFollows: true,
    });
    const list = await t.query(api.repos.followedBy, { userId: ada, paginationOpts: page });
    expect(list.page.map((r) => `${r.owner}/${r.repo}`)).toEqual(["acme/lib"]);

    await asUser(t, ada).mutation(api.repos.unfollow, { owner: "acme", repo: "lib" });
    await drain(t);
    expect(await asUser(t, ada).query(api.repos.status, { owner: "acme", repo: "lib" })).toEqual({
      followerCount: 0,
      viewerFollows: false,
    });
  });
});

describe("for you", () => {
  const base = {
    reactions: 0,
    replies: 0,
    reposts: 0,
    quotes: 0,
    bookmarks: 0,
    ageHours: 1,
    followsAuthor: false,
    followsRepo: false,
    engaged: false,
  };

  it("scores engagement over age", () => {
    expect(score({ ...base, replies: 3 })).toBeGreaterThan(score({ ...base, reactions: 3 }));
    expect(score({ ...base, ageHours: 1 })).toBeGreaterThan(score({ ...base, ageHours: 10 }));
    expect(score({ ...base, followsAuthor: true })).toBeCloseTo(score(base) * 1.6);
    expect(score({ ...base, followsRepo: true })).toBeCloseTo(score(base) * 1.4);
    // A star counts less than a follow, and not on top of one.
    expect(score({ ...base, starredRepo: true })).toBeCloseTo(score(base) * 1.2);
    expect(score({ ...base, followsRepo: true, starredRepo: true })).toBeCloseTo(score(base) * 1.4);
    expect(score({ ...base, engaged: true })).toBeCloseTo(score(base) * 0.3);
    expect(bucketOf(10 * 60 * 1000 + 5)).toBe(10 * 60 * 1000);
  });

  it("ranks a busy post above a newer quiet one, and boosts people you follow", async () => {
    const t = setup();
    const ada = await makeUser(t, { login: "ada" });
    const bob = await makeUser(t, { login: "bob" });
    const viewer = await makeUser(t, { login: "viewer" });
    await makePost(t, ada, { body: "busy", replyCount: 6, reactionTotal: 10 });
    vi.advanceTimersByTime(HOUR);
    await makePost(t, bob, { body: "quiet" });
    vi.advanceTimersByTime(HOUR);
    await makePost(t, bob, { body: "removed", replyCount: 50, removedAt: Date.now(), removedReason: "moderator" });

    const bucket = bucketOf(Date.now());
    let result = await t.query(api.feeds.forYou, { bucket, limit: 10 });
    expect(result.posts.map((p) => p.body)).toEqual(["busy", "quiet"]);
    expect(result.hasMore).toBe(false);

    await t.run((ctx) => ctx.db.insert("follows", { followerId: viewer, followeeId: bob }));
    const quiet = await asUser(t, viewer).query(api.feeds.forYou, { bucket, limit: 10 });
    expect(quiet.posts[0]?.body).toBe("busy");

    result = await t.query(api.feeds.forYou, { bucket, limit: 1 });
    expect(result.posts).toHaveLength(1);
    expect(result.hasMore).toBe(true);
  });

  it("ranks posts about repositories you starred on GitHub higher", async () => {
    const t = setup();
    const ada = await makeUser(t, { login: "ada" });
    const viewer = await makeUser(t, { login: "viewer" });
    await makePost(t, ada, { body: "starred", repoKey: repoKey("Ana", "Tempo") });
    vi.advanceTimersByTime(10 * 60 * 1000);
    await makePost(t, ada, { body: "newer", repoKey: repoKey("lantern-labs", "wick") });
    const bucket = bucketOf(Date.now());
    expect((await asUser(t, viewer).query(api.feeds.forYou, { bucket, limit: 10 })).posts[0]?.body).toBe("newer");
    await t.mutation(internal.network.record, {
      userId: viewer,
      following: [],
      followers: [],
      starred: ["ana/tempo"],
      announce: false,
    });
    expect((await asUser(t, viewer).query(api.feeds.forYou, { bucket, limit: 10 })).posts[0]?.body).toBe("starred");
  });

  it("falls back to older posts when the last 72 hours are quiet", async () => {
    const t = setup();
    const ada = await makeUser(t);
    await makePost(t, ada, { body: "old" });
    vi.advanceTimersByTime(10 * 24 * HOUR);
    const result = await t.query(api.feeds.forYou, { bucket: bucketOf(Date.now()), limit: 10 });
    expect(result.posts.map((p) => p.body)).toEqual(["old"]);
  });
});
