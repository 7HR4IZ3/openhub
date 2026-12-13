import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { bucketOf } from "@/convex/ranking";
import { MAX_MUTED_WORDS } from "@/convex/visibility";
import { repoKey } from "@/lib/source";
import { asUser, drain, makePost, makeUser, page, setup, type T } from "./helpers";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

async function follow(t: T, followerId: Id<"users">, followeeId: Id<"users">) {
  await asUser(t, followerId).mutation(api.social.follow, { userId: followeeId });
}

async function bodies(t: T, viewer: Id<"users">) {
  const as = asUser(t, viewer);
  const following = (await as.query(api.feeds.following, { paginationOpts: page })).page.map((e) => e.post.body);
  const forYou = (await as.query(api.feeds.forYou, { bucket: bucketOf(Date.now()), limit: 50 })).posts.map((p) => p.body);
  const global = (await as.query(api.posts.feed, { paginationOpts: page })).page.map((p) => p.body);
  return { following, forYou, global };
}

async function notificationKinds(t: T, userId: Id<"users">) {
  const list = await asUser(t, userId).query(api.notifications.list, { mentions: false, paginationOpts: page });
  return list.page.map((n) => n.kind);
}

describe("blocking", () => {
  it("removes follows both ways, with their feed items, and stops new follows", async () => {
    const t = setup();
    const ada = await makeUser(t, { login: "ada" });
    const bob = await makeUser(t, { login: "bob" });
    await makePost(t, bob, { body: "bob's post" });
    await follow(t, ada, bob);
    await follow(t, bob, ada);
    await drain(t);
    expect((await bodies(t, ada)).following).toEqual(["bob's post"]);

    await asUser(t, ada).mutation(api.privacy.block, { userId: bob });
    await asUser(t, ada).mutation(api.privacy.block, { userId: bob });
    await drain(t);
    const counts = await t.run(async (ctx) => ({
      follows: (await ctx.db.query("follows").collect()).length,
      ada: (await ctx.db.get(ada))?.followerCount,
      bob: (await ctx.db.get(bob))?.followingCount,
    }));
    expect(counts).toEqual({ follows: 0, ada: 0, bob: 0 });
    expect((await bodies(t, ada)).following).toEqual([]);

    await expect(follow(t, ada, bob)).rejects.toThrow(/can't follow/);
    await expect(follow(t, bob, ada)).rejects.toThrow(/can't follow/);
    await expect(asUser(t, ada).mutation(api.privacy.block, { userId: ada })).rejects.toThrow(/yourself/);

    expect(await asUser(t, ada).query(api.users.profile, { login: "bob" })).toMatchObject({
      viewerBlocks: true,
      blocksViewer: false,
    });
    expect(await asUser(t, bob).query(api.users.profile, { login: "ada" })).toMatchObject({
      viewerBlocks: false,
      blocksViewer: true,
    });
    const blocked = await asUser(t, ada).query(api.privacy.blocked, { paginationOpts: page });
    expect(blocked.page.map((u) => u.login)).toEqual(["bob"]);

    await asUser(t, ada).mutation(api.privacy.unblock, { userId: bob });
    await follow(t, bob, ada);
    expect((await asUser(t, ada).query(api.privacy.blocked, { paginationOpts: page })).page).toEqual([]);
  });

  it("hides each person's posts from the other everywhere, both ways", async () => {
    const t = setup();
    const ada = await makeUser(t);
    const bob = await makeUser(t);
    const cat = await makeUser(t);
    const adaPost = await makePost(t, ada, { body: "ada" });
    const bobPost = await makePost(t, bob, { body: "bob" });
    const bobReply = await makePost(t, bob, { body: "bob replies", isReply: true, replyToId: adaPost, rootId: adaPost });
    const catQuote = await asUser(t, cat).mutation(api.posts.createText, { body: "cat quotes", quoteOfId: bobPost });

    await asUser(t, ada).mutation(api.privacy.block, { userId: bob });

    for (const [viewer, hidden, other] of [
      [ada, bobPost, "bob"],
      [bob, adaPost, "ada"],
    ] as const) {
      const as = asUser(t, viewer);
      expect(await as.query(api.posts.get, { postId: hidden })).toBeNull();
      expect((await bodies(t, viewer)).global).not.toContain(other);
      expect((await bodies(t, viewer)).forYou).not.toContain(other);
      const authorId = viewer === ada ? bob : ada;
      expect((await as.query(api.posts.byAuthor, { authorId, paginationOpts: page })).page).toEqual([]);
    }
    const thread = await asUser(t, ada).query(api.posts.replies, { postId: adaPost, paginationOpts: page });
    expect(thread.page.map((p) => p._id)).not.toContain(bobReply);
    expect((await asUser(t, ada).query(api.posts.get, { postId: catQuote }))?.quoted).toEqual({ available: false });
    // Someone else still sees everything.
    expect((await asUser(t, cat).query(api.posts.get, { postId: catQuote }))?.quoted?.available).toBe(true);
  });

  it("stops replies, quotes, reactions, reposts and bookmarks either way", async () => {
    const t = setup();
    const ada = await makeUser(t);
    const bob = await makeUser(t);
    const adaPost = await makePost(t, ada);
    const bobPost = await makePost(t, bob);
    await asUser(t, bob).mutation(api.privacy.block, { userId: ada });

    for (const [as, postId] of [
      [asUser(t, ada), bobPost],
      [asUser(t, bob), adaPost],
    ] as const) {
      await expect(as.mutation(api.posts.reply, { postId, body: "hi" })).rejects.toThrow(/isn't available/);
      await expect(as.mutation(api.posts.createText, { body: "hm", quoteOfId: postId })).rejects.toThrow(
        /isn't available/,
      );
      await expect(as.mutation(api.social.react, { postId, kind: "like" })).rejects.toThrow(/isn't available/);
      await expect(as.mutation(api.social.setRepost, { postId, reposted: true })).rejects.toThrow(/isn't available/);
      await expect(as.mutation(api.social.setBookmark, { postId, saved: true })).rejects.toThrow(/isn't available/);
    }
  });

  it("sends no notifications across a block, and hides earlier ones", async () => {
    const t = setup();
    const ada = await makeUser(t, { login: "ada" });
    const bob = await makeUser(t, { login: "bob" });
    const adaPost = await makePost(t, ada);
    await asUser(t, bob).mutation(api.social.react, { postId: adaPost, kind: "like" });
    expect(await notificationKinds(t, ada)).toEqual(["reaction"]);

    await asUser(t, ada).mutation(api.privacy.block, { userId: bob });
    expect(await notificationKinds(t, ada)).toEqual([]);
    await asUser(t, bob).mutation(api.posts.createText, { body: "hey @ada" });
    await asUser(t, ada).mutation(api.posts.createText, { body: "hey @bob" });
    await asUser(t, ada).mutation(api.privacy.unblock, { userId: bob });
    expect(await notificationKinds(t, ada)).toEqual(["reaction"]);
    expect(await notificationKinds(t, bob)).toEqual([]);
  });

  it("keeps a blocked author's posts out of feeds written by fan-out", async () => {
    const t = setup();
    const ada = await makeUser(t);
    const bob = await makeUser(t);
    const cat = await makeUser(t);
    const key = repoKey("acme", "lib");
    await t.run(async (ctx) => {
      await ctx.db.insert("repoFollows", { userId: ada, repoKey: key });
      await ctx.db.insert("follows", { followerId: ada, followeeId: cat });
    });
    await asUser(t, ada).mutation(api.privacy.block, { userId: bob });

    const postId = await makePost(t, bob, { repoKey: key });
    await t.mutation(internal.fanout.fanOutPost, { postId });
    await asUser(t, cat).mutation(api.social.setRepost, { postId, reposted: true });
    await drain(t);
    const items = await t.run((ctx) =>
      ctx.db
        .query("feedItems")
        .withIndex("by_owner", (q) => q.eq("ownerId", ada))
        .collect(),
    );
    expect(items).toEqual([]);
  });
});

describe("muting", () => {
  it("hides a muted account from feeds and notifications, but not its profile", async () => {
    const t = setup();
    const ada = await makeUser(t, { login: "ada" });
    const bob = await makeUser(t, { login: "bob" });
    const cat = await makeUser(t, { login: "cat" });
    await follow(t, ada, bob);
    await follow(t, ada, cat);
    await asUser(t, bob).mutation(api.posts.createText, { body: "from bob" });
    const catPost = await asUser(t, cat).mutation(api.posts.createText, { body: "from cat" });
    await drain(t);
    await asUser(t, bob).mutation(api.social.setRepost, { postId: catPost, reposted: true });
    await drain(t);

    await asUser(t, ada).mutation(api.privacy.muteUser, { userId: bob, muted: true });
    const seen = await bodies(t, ada);
    expect(seen.following).toEqual(["from cat"]);
    expect(seen.forYou).toEqual(["from cat"]);
    expect(seen.global).toEqual(["from cat"]);
    const profile = await asUser(t, ada).query(api.posts.byAuthor, { authorId: bob, paginationOpts: page });
    expect(profile.page.map((p) => p.body)).toEqual(["from bob"]);
    expect((await asUser(t, ada).query(api.users.profile, { login: "bob" }))?.viewerMutes).toBe(true);

    // Bob's repost of Cat's post doesn't show; Cat's own copy does.
    const following = (await asUser(t, ada).query(api.feeds.following, { paginationOpts: page })).page;
    expect(following.map((e) => e.reason)).toEqual(["author"]);

    const adaPost = await makePost(t, ada);
    await asUser(t, bob).mutation(api.social.react, { postId: adaPost, kind: "til" });
    expect(await notificationKinds(t, ada)).toEqual([]);

    await asUser(t, ada).mutation(api.privacy.muteUser, { userId: bob, muted: false });
    expect((await bodies(t, ada)).global).toEqual(["A post", "from cat", "from bob"]);
    await expect(asUser(t, ada).mutation(api.privacy.muteUser, { userId: ada, muted: true })).rejects.toThrow(
      /yourself/,
    );
  });

  it("hides posts about a muted repository from feeds", async () => {
    const t = setup();
    const ada = await makeUser(t);
    const bob = await makeUser(t);
    await makePost(t, bob, { body: "about lib", repoKey: repoKey("acme", "lib") });
    await makePost(t, bob, { body: "plain" });
    await asUser(t, ada).mutation(api.privacy.muteRepo, { owner: "Acme", repo: "Lib", muted: true });
    expect((await bodies(t, ada)).global).toEqual(["plain"]);
    const repos = await asUser(t, ada).query(api.privacy.mutes, { kind: "repo", paginationOpts: page });
    expect(repos.page.map((m) => m.label)).toEqual(["acme/lib"]);
    // The repository's own discussion still shows it.
    const discussion = await asUser(t, ada).query(api.posts.byRepo, { owner: "acme", repo: "lib", paginationOpts: page });
    expect(discussion.page).toHaveLength(1);
  });

  it("matches muted words as whole words in any case, and never hides your own posts", async () => {
    const t = setup();
    const ada = await makeUser(t);
    const bob = await makeUser(t);
    await makePost(t, bob, { body: "I love Rust!" });
    await makePost(t, bob, { body: "a trusty tool" });
    await makePost(t, bob, { body: "the borrow   checker again" });
    await makePost(t, ada, { body: "my rust notes" });

    const as = asUser(t, ada);
    expect(await as.mutation(api.privacy.muteWord, { word: "  RUST " })).toBe("rust");
    await as.mutation(api.privacy.muteWord, { word: "rust" });
    await as.mutation(api.privacy.muteWord, { word: "Borrow Checker" });
    expect((await bodies(t, ada)).global).toEqual(["my rust notes", "a trusty tool"]);

    const words = await as.query(api.privacy.mutes, { kind: "word", paginationOpts: page });
    expect(words.page.map((m) => m.label)).toEqual(["borrow checker", "rust"]);
    await as.mutation(api.privacy.unmute, { muteId: words.page[1]!._id });
    expect((await bodies(t, ada)).global).toContain("I love Rust!");

    await expect(as.mutation(api.privacy.muteWord, { word: "   " })).rejects.toThrow(/Enter a word/);
    // Someone else's mute can't be removed.
    await expect(
      asUser(t, bob).mutation(api.privacy.unmute, { muteId: words.page[0]!._id }),
    ).resolves.toBeNull();
    expect((await as.query(api.privacy.mutes, { kind: "word", paginationOpts: page })).page).toHaveLength(1);
  });

  it("caps muted words", async () => {
    const t = setup();
    const ada = await makeUser(t);
    await t.run(async (ctx) => {
      for (let i = 0; i < MAX_MUTED_WORDS; i++) await ctx.db.insert("mutes", { userId: ada, kind: "word", value: `w${i}` });
    });
    await expect(asUser(t, ada).mutation(api.privacy.muteWord, { word: "one more" })).rejects.toThrow(/up to/);
  });

  it("requires sign-in", async () => {
    const t = setup();
    const bob = await makeUser(t);
    await expect(t.mutation(api.privacy.block, { userId: bob })).rejects.toThrow(/Sign in/);
    await expect(t.mutation(api.privacy.muteWord, { word: "x" })).rejects.toThrow(/Sign in/);
    await expect(t.query(api.privacy.blocked, { paginationOpts: page })).rejects.toThrow(/Sign in/);
  });
});
