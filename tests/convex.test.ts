import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "@/convex/_generated/api";
import { asUser, drain, getPost, makePost, makeUser, page, setup } from "./helpers";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("signed-out access", () => {
  it("reads an empty feed", async () => {
    const t = setup();
    const result = await t.query(api.posts.feed, { paginationOpts: page });
    expect(result.page).toEqual([]);
  });

  it("refuses to post, reply, react or delete without a session", async () => {
    const t = setup();
    const authorId = await makeUser(t);
    const postId = await makePost(t, authorId);
    await expect(t.mutation(api.posts.createText, { body: "hi" })).rejects.toThrow(/Sign in/);
    await expect(t.mutation(api.posts.reply, { postId, body: "hi" })).rejects.toThrow(/Sign in/);
    await expect(t.mutation(api.social.react, { postId, kind: "like" })).rejects.toThrow(/Sign in/);
    await expect(t.mutation(api.posts.remove, { postId })).rejects.toThrow(/Sign in/);
  });

  it("returns null for a malformed post id instead of throwing", async () => {
    const t = setup();
    expect(await t.query(api.posts.get, { postId: "not-an-id" })).toBeNull();
  });

  it("shows posts with their author and no reaction for anonymous readers", async () => {
    const t = setup();
    const authorId = await makeUser(t, { login: "ada", name: "Ada" });
    const postId = await makePost(t, authorId, { body: "Look at this" });
    const post = await t.query(api.posts.get, { postId });
    expect(post?.author?.login).toBe("ada");
    expect(post?.viewerReaction).toBeNull();
    expect(post?.viewerIsAuthor).toBe(false);
  });
});

describe("reactions", () => {
  it("keeps counts exact as a reaction is added, changed and removed", async () => {
    const t = setup();
    const ada = await makeUser(t);
    const bob = await makeUser(t);
    const postId = await makePost(t, ada);

    await asUser(t, bob).mutation(api.social.react, { postId, kind: "like" });
    let post = await getPost(t, postId);
    expect(post?.reactionTotal).toBe(1);
    expect(post?.reactionCounts?.like).toBe(1);

    await asUser(t, bob).mutation(api.social.react, { postId, kind: "bug" });
    post = await getPost(t, postId);
    expect(post?.reactionTotal).toBe(1);
    expect(post?.reactionCounts).toMatchObject({ like: 0, bug: 1 });
    expect((await asUser(t, bob).query(api.posts.get, { postId }))?.viewerReaction).toBe("bug");

    // Repeating the same reaction changes nothing.
    await asUser(t, bob).mutation(api.social.react, { postId, kind: "bug" });
    expect((await getPost(t, postId))?.reactionTotal).toBe(1);

    await asUser(t, bob).mutation(api.social.react, { postId, kind: null });
    post = await getPost(t, postId);
    expect(post?.reactionTotal).toBe(0);
    expect(post?.reactionCounts?.bug).toBe(0);
  });

  it("counts concurrent reactions from different people", async () => {
    const t = setup();
    const author = await makeUser(t);
    const postId = await makePost(t, author);
    const people = await Promise.all(Array.from({ length: 5 }, () => makeUser(t)));
    await Promise.all(people.map((id) => asUser(t, id).mutation(api.social.react, { postId, kind: "like" })));
    expect((await getPost(t, postId))?.reactionTotal).toBe(5);
  });

  it("removes a deleted post's reactions in the background", async () => {
    const t = setup();
    const ada = await makeUser(t);
    const bob = await makeUser(t);
    const postId = await makePost(t, ada);
    await asUser(t, bob).mutation(api.social.react, { postId, kind: "til" });
    await asUser(t, ada).mutation(api.posts.remove, { postId });
    await drain(t);
    const left = await t.run((ctx) => ctx.db.query("reactions").collect());
    expect(left).toEqual([]);
  });
});

describe("replies", () => {
  it("threads replies and keeps reply counts", async () => {
    const t = setup();
    const ada = await makeUser(t, { login: "ada" });
    const bob = await makeUser(t, { login: "bob" });
    const rootId = await makePost(t, ada);

    const r1 = await asUser(t, bob).mutation(api.posts.reply, { postId: rootId, body: "First" });
    const r2 = await asUser(t, ada).mutation(api.posts.reply, { postId: r1, body: "Nested" });

    expect((await getPost(t, rootId))?.replyCount).toBe(1);
    expect((await getPost(t, r1))?.replyCount).toBe(1);
    const nested = await getPost(t, r2);
    expect(nested?.rootId).toBe(rootId);
    expect(nested?.replyToId).toBe(r1);

    const replies = await t.query(api.posts.replies, { postId: rootId, paginationOpts: page });
    expect(replies.page.map((p) => p.body)).toEqual(["First"]);
    expect(replies.page[0]?.replyToLogin).toBe("ada");

    const chain = await t.query(api.posts.ancestors, { postId: r2 });
    expect(chain.posts.map((p) => p._id)).toEqual([rootId, r1]);

    // Replies stay out of the feeds.
    const feed = await t.query(api.posts.feed, { paginationOpts: page });
    expect(feed.page.map((p) => p._id)).toEqual([rootId]);
    const profile = await t.query(api.posts.byAuthor, { authorId: bob, paginationOpts: page });
    expect(profile.page).toEqual([]);
  });

  it("can't reply to a removed post", async () => {
    const t = setup();
    const ada = await makeUser(t);
    const postId = await makePost(t, ada, { removedAt: Date.now(), removedReason: "author" });
    await expect(asUser(t, ada).mutation(api.posts.reply, { postId, body: "hi" })).rejects.toThrow(/isn't available/);
  });
});

describe("deleting posts", () => {
  it("hard-deletes a post without replies", async () => {
    const t = setup();
    const ada = await makeUser(t);
    const postId = await makePost(t, ada);
    await asUser(t, ada).mutation(api.posts.remove, { postId });
    expect(await getPost(t, postId)).toBeNull();
  });

  it("leaves a tombstone while replies exist, and clears it after the last one goes", async () => {
    const t = setup();
    const ada = await makeUser(t);
    const bob = await makeUser(t);
    const postId = await makePost(t, ada, { body: "secret" });
    const replyId = await asUser(t, bob).mutation(api.posts.reply, { postId, body: "Reply" });

    await asUser(t, ada).mutation(api.posts.remove, { postId });
    const tomb = await t.query(api.posts.get, { postId });
    expect(tomb?.removed).toBe("author");
    expect(tomb?.body).toBe("");
    expect(tomb?.author).toBeNull();
    expect((await getPost(t, postId))?.body).toBe("");
    expect((await t.query(api.posts.feed, { paginationOpts: page })).page).toEqual([]);
    const replies = await t.query(api.posts.replies, { postId, paginationOpts: page });
    expect(replies.page).toHaveLength(1);

    await asUser(t, bob).mutation(api.posts.remove, { postId: replyId });
    expect(await getPost(t, postId)).toBeNull();
  });

  it("only lets authors delete their posts", async () => {
    const t = setup();
    const ada = await makeUser(t);
    const bob = await makeUser(t);
    const postId = await makePost(t, ada);
    await expect(asUser(t, bob).mutation(api.posts.remove, { postId })).rejects.toThrow(/your own/);
  });
});

describe("suspension and roles", () => {
  it("hides a suspended author's posts from everyone but them", async () => {
    const t = setup();
    const ada = await makeUser(t, { suspendedAt: Date.now() });
    const bob = await makeUser(t);
    const postId = await makePost(t, ada);
    expect((await t.query(api.posts.feed, { paginationOpts: page })).page).toEqual([]);
    expect(await asUser(t, bob).query(api.posts.get, { postId })).toBeNull();
    expect((await asUser(t, bob).query(api.posts.byAuthor, { authorId: ada, paginationOpts: page })).page).toEqual([]);
    expect(await asUser(t, ada).query(api.posts.get, { postId })).not.toBeNull();
  });

  it("lets suspended people read but not write", async () => {
    const t = setup();
    const ada = await makeUser(t, { suspendedAt: Date.now() });
    const bob = await makeUser(t);
    const postId = await makePost(t, bob);
    await expect(asUser(t, ada).mutation(api.posts.createText, { body: "hi" })).rejects.toThrow(/suspended/);
    await expect(asUser(t, ada).mutation(api.social.react, { postId, kind: "like" })).rejects.toThrow(/suspended/);
    const viewer = await asUser(t, ada).query(api.users.viewer, {});
    expect(viewer?.suspended).toBe(true);
  });

  it("makes the logins in ADMIN_GITHUB_LOGINS admins at sign-in", async () => {
    const t = setup();
    vi.stubEnv("ADMIN_GITHUB_LOGINS", "someone, 7HR4IZ3");
    try {
      const profile = { id: "99", login: "7hr4iz3", emailVerified: false };
      const userId = await t.mutation(internal.users.createUser, { method: { name: "github", profile } });
      expect((await t.run((ctx) => ctx.db.get(userId)))?.role).toBe("admin");

      const other = await t.mutation(internal.users.createUser, {
        method: { name: "github", profile: { id: "100", login: "ada", emailVerified: false } },
      });
      expect((await t.run((ctx) => ctx.db.get(other)))?.role).toBe("user");
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe("rate limits", () => {
  it("holds new accounts to 10 posts an hour, with a retry time", async () => {
    const t = setup();
    const ada = await makeUser(t);
    for (let i = 0; i < 10; i++) {
      await asUser(t, ada).mutation(api.posts.createText, { body: `Post ${i}` });
    }
    await expect(asUser(t, ada).mutation(api.posts.createText, { body: "One more" })).rejects.toThrow(
      /posting quickly\. Try again in \d+ minutes?/,
    );
  });

  it("gives accounts older than a week 30 posts an hour", async () => {
    const t = setup();
    const ada = await makeUser(t);
    vi.advanceTimersByTime(8 * 24 * 60 * 60 * 1000);
    for (let i = 0; i < 30; i++) {
      await asUser(t, ada).mutation(api.posts.createText, { body: `Post ${i}` });
    }
    await expect(asUser(t, ada).mutation(api.posts.createText, { body: "One more" })).rejects.toThrow(
      /posting quickly/,
    );
  });
});

describe("v3 migrations", () => {
  async function seedV2(t: ReturnType<typeof setup>) {
    return await t.run(async (ctx) => {
      const ada = await ctx.db.insert("users", { githubId: "1", login: "ada", name: null, avatarUrl: null });
      const bob = await ctx.db.insert("users", { githubId: "2", login: "bob", name: null, avatarUrl: null });
      const postId = await ctx.db.insert("posts", {
        authorId: ada,
        body: "v2 post",
        repoKey: "github:o/r",
        source: {
          provider: "github",
          owner: "o",
          repo: "r",
          commitSha: "a".repeat(40),
          ref: "main",
          path: "src/x.ts",
          startLine: 1,
          endLine: 2,
          language: "typescript",
          code: "a\nb",
          license: null,
        },
        likeCount: 2,
        commentCount: 2,
      });
      await ctx.db.insert("likes", { postId, userId: ada });
      await ctx.db.insert("likes", { postId, userId: bob });
      await ctx.db.insert("comments", { postId, authorId: bob, body: "first" });
      await ctx.db.insert("comments", { postId, authorId: ada, body: "second" });
      return { postId, ada, bob };
    });
  }

  it("reads v2 posts before the migration runs", async () => {
    const t = setup();
    const { postId } = await seedV2(t);
    const post = await t.query(api.posts.get, { postId });
    expect(post?.sources[0]?.path).toBe("src/x.ts");
    expect(post?.reactionTotal).toBe(2);
    expect(post?.replyCount).toBe(2);
    const feed = await t.query(api.posts.feed, { paginationOpts: page });
    expect(feed.page.map((p) => p._id)).toEqual([postId]);
  });

  it("moves sources, comments and likes, and is safe to run twice", async () => {
    const t = setup();
    const { postId, bob } = await seedV2(t);

    for (let run = 0; run < 2; run++) {
      await t.mutation(internal.migrations.runAll, {});
      await drain(t);

      const post = await getPost(t, postId);
      expect(post?.source).toBeUndefined();
      expect(post?.likeCount).toBeUndefined();
      expect(post?.isReply).toBe(false);
      expect(post?.sources?.[0]).toMatchObject({ kind: "lines", path: "src/x.ts" });
      expect(post?.reactionTotal).toBe(2);
      expect(post?.reactionCounts?.like).toBe(2);
      expect(post?.replyCount).toBe(2);

      const counts = await t.run(async (ctx) => ({
        likes: (await ctx.db.query("likes").collect()).length,
        comments: (await ctx.db.query("comments").collect()).length,
        reactions: (await ctx.db.query("reactions").collect()).length,
        users: (await ctx.db.query("users").collect()).map((u) => u.role),
      }));
      expect(counts).toEqual({ likes: 0, comments: 0, reactions: 2, users: ["user", "user"] });
    }

    const replies = await t.query(api.posts.replies, { postId, paginationOpts: page });
    expect(replies.page.map((r) => r.body)).toEqual(["first", "second"]);
    expect(replies.page[0]?.author?._id).toBe(bob);
    expect((await t.query(api.posts.feed, { paginationOpts: page })).page.map((p) => p._id)).toEqual([postId]);
  });
});
