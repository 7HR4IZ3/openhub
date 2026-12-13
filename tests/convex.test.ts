/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "@/convex/_generated/api";
import schema from "@/convex/schema";

const modules = import.meta.glob("../convex/**/*.*s");

describe("signed-out access", () => {
  it("reads an empty feed", async () => {
    const t = convexTest(schema, modules);
    const page = await t.query(api.posts.feed, { paginationOpts: { numItems: 10, cursor: null } });
    expect(page.page).toEqual([]);
  });

  it("refuses to post or like without a session", async () => {
    const t = convexTest(schema, modules);
    await expect(t.mutation(api.posts.createText, { body: "hi" })).rejects.toThrow(/Sign in/);
    const postId = await t.run(async (ctx) => {
      const authorId = await ctx.db.insert("users", { githubId: "1", login: "ada", name: null, avatarUrl: null });
      return ctx.db.insert("posts", { authorId, body: "x", source: null, repoKey: null, likeCount: 0, commentCount: 0 });
    });
    await expect(t.mutation(api.social.toggleLike, { postId })).rejects.toThrow(/Sign in/);
    await expect(t.mutation(api.posts.remove, { postId })).rejects.toThrow(/your own/);
  });

  it("returns null for a malformed post id instead of throwing", async () => {
    const t = convexTest(schema, modules);
    expect(await t.query(api.posts.get, { postId: "not-an-id" })).toBeNull();
  });

  it("shows posts with their author and hides like state from anonymous readers", async () => {
    const t = convexTest(schema, modules);
    const postId = await t.run(async (ctx) => {
      const authorId = await ctx.db.insert("users", { githubId: "1", login: "ada", name: "Ada", avatarUrl: null });
      return await ctx.db.insert("posts", {
        authorId,
        body: "Look at this",
        source: null,
        repoKey: null,
        likeCount: 2,
        commentCount: 0,
      });
    });
    const post = await t.query(api.posts.get, { postId });
    expect(post?.author?.login).toBe("ada");
    expect(post?.viewerHasLiked).toBe(false);
    expect(post?.viewerIsAuthor).toBe(false);
  });
});
