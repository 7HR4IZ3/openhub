import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "@/convex/_generated/api";
import { extractMentions } from "@/lib/source";
import { asUser, drain, getPost, makePost, makeUser, page, setup } from "./helpers";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("follows", () => {
  it("follows and unfollows idempotently, keeping counts", async () => {
    const t = setup();
    const ada = await makeUser(t, { login: "ada" });
    const bob = await makeUser(t, { login: "Bob" });

    await asUser(t, ada).mutation(api.social.follow, { userId: bob });
    await asUser(t, ada).mutation(api.social.follow, { userId: bob });
    let profile = await asUser(t, ada).query(api.users.profile, { login: "bob" });
    expect(profile).toMatchObject({ followerCount: 1, viewerFollows: true, followsViewer: false });
    expect((await t.query(api.users.profile, { login: "ada" }))?.followingCount).toBe(1);

    const followers = await asUser(t, bob).query(api.social.followers, { userId: bob, paginationOpts: page });
    expect(followers.page.map((e) => e.user.login)).toEqual(["ada"]);
    expect(followers.page[0]?.viewerFollows).toBe(false);

    await asUser(t, ada).mutation(api.social.unfollow, { userId: bob });
    await asUser(t, ada).mutation(api.social.unfollow, { userId: bob });
    profile = await asUser(t, ada).query(api.users.profile, { login: "Bob" });
    expect(profile).toMatchObject({ followerCount: 0, viewerFollows: false });
  });

  it("refuses to follow yourself", async () => {
    const t = setup();
    const ada = await makeUser(t);
    await expect(asUser(t, ada).mutation(api.social.follow, { userId: ada })).rejects.toThrow(/yourself/);
  });
});

describe("bookmarks", () => {
  it("saves privately, keeps bookmarkCount and lists newest first", async () => {
    const t = setup();
    const ada = await makeUser(t);
    const bob = await makeUser(t);
    const p1 = await makePost(t, bob, { body: "one" });
    const p2 = await makePost(t, bob, { body: "two" });

    await asUser(t, ada).mutation(api.social.setBookmark, { postId: p1, saved: true });
    await asUser(t, ada).mutation(api.social.setBookmark, { postId: p2, saved: true });
    await asUser(t, ada).mutation(api.social.setBookmark, { postId: p2, saved: true });
    expect((await getPost(t, p2))?.bookmarkCount).toBe(1);

    const list = await asUser(t, ada).query(api.social.bookmarks, { paginationOpts: page });
    expect(list.page.map((p) => p.body)).toEqual(["two", "one"]);
    expect(list.page[0]?.viewerBookmarked).toBe(true);
    expect((await asUser(t, bob).query(api.posts.get, { postId: p1 }))?.viewerBookmarked).toBe(false);

    await asUser(t, ada).mutation(api.social.setBookmark, { postId: p2, saved: false });
    expect((await getPost(t, p2))?.bookmarkCount).toBe(0);
    await expect(t.query(api.social.bookmarks, { paginationOpts: page })).rejects.toThrow(/Sign in/);
  });

  it("drops bookmarks when the post is deleted", async () => {
    const t = setup();
    const ada = await makeUser(t);
    const bob = await makeUser(t);
    const postId = await makePost(t, bob);
    await asUser(t, ada).mutation(api.social.setBookmark, { postId, saved: true });
    await asUser(t, bob).mutation(api.posts.remove, { postId });
    await drain(t);
    expect((await asUser(t, ada).query(api.social.bookmarks, { paginationOpts: page })).page).toEqual([]);
    expect(await t.run((ctx) => ctx.db.query("bookmarks").collect())).toEqual([]);
  });
});

describe("notifications", () => {
  async function inbox(t: ReturnType<typeof setup>, userId: Parameters<typeof asUser>[1], mentions = false) {
    const as = asUser(t, userId);
    return {
      unread: await as.query(api.notifications.unreadCount, {}),
      list: (await as.query(api.notifications.list, { mentions, paginationOpts: page })).page,
    };
  }

  it("groups reactions on a post and counts unread groups", async () => {
    const t = setup();
    const ada = await makeUser(t, { login: "ada" });
    const people = await Promise.all(["b", "c", "d", "e"].map((login) => makeUser(t, { login })));
    const postId = await makePost(t, ada);

    for (const id of people) await asUser(t, id).mutation(api.social.react, { postId, kind: "like" });
    let box = await inbox(t, ada);
    expect(box.unread).toBe(1);
    expect(box.list).toHaveLength(1);
    expect(box.list[0]).toMatchObject({ kind: "reaction", count: 4, read: false });
    expect(box.list[0]?.actors.map((a) => a.login)).toEqual(["e", "d", "c"]);

    // Changing or removing a reaction sends nothing new.
    await asUser(t, people[0]!).mutation(api.social.react, { postId, kind: "bug" });
    // Only love, idea and bug are offered now.
    await expect(asUser(t, people[0]!).mutation(api.social.react, { postId, kind: "wow" })).rejects.toThrow(
      /isn't available/,
    );
    await asUser(t, people[1]!).mutation(api.social.react, { postId, kind: null });
    expect((await inbox(t, ada)).list[0]?.count).toBe(4);

    await asUser(t, ada).mutation(api.notifications.markAllRead, {});
    box = await inbox(t, ada);
    expect(box.unread).toBe(0);
    expect(box.list[0]?.read).toBe(true);

    // A new reaction bumps the read group back to unread.
    const late = await makeUser(t, { login: "late" });
    await asUser(t, late).mutation(api.social.react, { postId, kind: "til" });
    box = await inbox(t, ada);
    expect(box.unread).toBe(1);
    expect(box.list[0]).toMatchObject({ count: 5, read: false });
  });

  it("notifies replies, follows and mentions, but never your own actions", async () => {
    const t = setup();
    const ada = await makeUser(t, { login: "Ada" });
    const bob = await makeUser(t, { login: "bob" });
    const postId = await makePost(t, ada);

    await asUser(t, ada).mutation(api.social.react, { postId, kind: "like" });
    await asUser(t, ada).mutation(api.posts.reply, { postId, body: "my own reply" });
    expect((await inbox(t, ada)).unread).toBe(0);

    await asUser(t, bob).mutation(api.posts.reply, { postId, body: "Nice, @ada and @nobody" });
    await asUser(t, bob).mutation(api.social.follow, { userId: ada });
    await asUser(t, bob).mutation(api.posts.createText, { body: "cc @ADA, see `@ada` in code" });

    const box = await inbox(t, ada);
    expect(box.list.map((n) => n.kind).sort()).toEqual(["follow", "mention", "reply"]);
    expect(box.unread).toBe(3);
    const mentions = await inbox(t, ada, true);
    expect(mentions.list).toHaveLength(1);
    expect(mentions.list[0]?.post?.excerpt).toContain("cc @ADA");
  });

  it("skips suspended actors and hides notifications about deleted posts", async () => {
    const t = setup();
    const ada = await makeUser(t);
    const bad = await makeUser(t);
    const bob = await makeUser(t);
    const postId = await makePost(t, ada);
    await t.run((ctx) => ctx.db.patch(bad, { suspendedAt: Date.now() }));
    await expect(asUser(t, bad).mutation(api.social.react, { postId, kind: "like" })).rejects.toThrow(/suspended/);

    await asUser(t, bob).mutation(api.social.react, { postId, kind: "like" });
    expect((await inbox(t, ada)).list).toHaveLength(1);
    await asUser(t, ada).mutation(api.posts.remove, { postId });
    expect((await inbox(t, ada)).list).toHaveLength(0);
  });

  it("stays quiet while migrations move v2 likes and comments", async () => {
    const t = setup();
    const { ada } = await t.run(async (ctx) => {
      const ada = await ctx.db.insert("users", { githubId: "1", login: "ada", name: null, avatarUrl: null });
      const bob = await ctx.db.insert("users", { githubId: "2", login: "bob", name: null, avatarUrl: null });
      const postId = await ctx.db.insert("posts", {
        authorId: ada,
        body: "v2",
        repoKey: null,
        source: null,
        likeCount: 1,
        commentCount: 1,
      });
      await ctx.db.insert("likes", { postId, userId: bob });
      await ctx.db.insert("comments", { postId, authorId: bob, body: "hi @ada" });
      return { ada };
    });
    await t.mutation(internal.migrations.runAll, {});
    await drain(t);
    expect((await inbox(t, ada)).list).toEqual([]);
  });
});

describe("extractMentions", () => {
  it("finds logins outside code and emails", () => {
    expect(extractMentions("hi @Ada and @bob-x, mail a@b.com, `@code` ```\n@block\n```")).toEqual(["ada", "bob-x"]);
    expect(extractMentions("@a- @-b @ok")).toEqual(["ok"]);
    expect(extractMentions("(@paren) @dup @Dup")).toEqual(["paren", "dup"]);
  });
});

describe("reactors", () => {
  it("lists who reacted, by kind", async () => {
    const t = setup();
    const ada = await makeUser(t);
    const bob = await makeUser(t, { login: "bob" });
    const cy = await makeUser(t, { login: "cy" });
    const postId = await makePost(t, ada);
    await asUser(t, bob).mutation(api.social.react, { postId, kind: "til" });
    await asUser(t, cy).mutation(api.social.react, { postId, kind: "like" });
    const all = await t.query(api.social.reactors, { postId, kind: null, paginationOpts: page });
    expect(all.page.map((r) => r.user.login).sort()).toEqual(["bob", "cy"]);
    const til = await t.query(api.social.reactors, { postId, kind: "til", paginationOpts: page });
    expect(til.page.map((r) => r.user.login)).toEqual(["bob"]);
  });

  it("shows no one for a post the viewer can't see, and hides people either side blocks", async () => {
    const t = setup();
    const ada = await makeUser(t);
    const bob = await makeUser(t, { login: "bob" });
    const cy = await makeUser(t, { login: "cy" });
    const postId = await makePost(t, ada);
    await asUser(t, bob).mutation(api.social.react, { postId, kind: "like" });
    await asUser(t, cy).mutation(api.social.react, { postId, kind: "like" });
    await asUser(t, cy).mutation(api.privacy.block, { userId: bob });
    const forCy = await asUser(t, cy).query(api.social.reactors, { postId, kind: null, paginationOpts: page });
    expect(forCy.page.map((r) => r.user.login)).toEqual(["cy"]);
    await t.run(async (ctx) => ctx.db.patch(postId, { heldAt: Date.now() }));
    const held = await t.query(api.social.reactors, { postId, kind: null, paginationOpts: page });
    expect(held.page).toEqual([]);
    const forAda = await asUser(t, ada).query(api.social.reactors, { postId, kind: null, paginationOpts: page });
    expect(forAda.page).toHaveLength(2);
  });
});
