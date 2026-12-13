import { getAuthUserId } from "@convex-dev/auth/server";
import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { cleanText, MAX_COMMENT_CHARS, toPublicUser, vPublicUser } from "./model";

export const toggleLike = mutation({
  args: { postId: v.id("posts") },
  returns: v.object({ liked: v.boolean(), likeCount: v.number() }),
  handler: async (ctx, { postId }) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) throw new ConvexError("Sign in to like posts.");
    const post = await ctx.db.get(postId);
    if (post === null) throw new ConvexError("This post was deleted.");
    const existing = await ctx.db
      .query("likes")
      .withIndex("by_post_user", (q) => q.eq("postId", postId).eq("userId", userId))
      .unique();
    if (existing) {
      await ctx.db.delete(existing._id);
      const likeCount = Math.max(0, post.likeCount - 1);
      await ctx.db.patch(postId, { likeCount });
      return { liked: false, likeCount };
    }
    await ctx.db.insert("likes", { postId, userId });
    const likeCount = post.likeCount + 1;
    await ctx.db.patch(postId, { likeCount });
    return { liked: true, likeCount };
  },
});

const vCommentView = v.object({
  _id: v.id("comments"),
  _creationTime: v.number(),
  body: v.string(),
  author: v.union(vPublicUser, v.null()),
  viewerIsAuthor: v.boolean(),
});

export const comments = query({
  args: { postId: v.id("posts"), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(vCommentView),
  handler: async (ctx, { postId, paginationOpts }) => {
    const viewerId = await getAuthUserId(ctx);
    const page = await ctx.db
      .query("comments")
      .withIndex("by_post", (q) => q.eq("postId", postId))
      .order("asc")
      .paginate(paginationOpts);
    return {
      ...page,
      page: await Promise.all(
        page.page.map(async (c) => {
          const author = await ctx.db.get(c.authorId);
          return {
            _id: c._id,
            _creationTime: c._creationTime,
            body: c.body,
            author: author ? toPublicUser(author) : null,
            viewerIsAuthor: viewerId === c.authorId,
          };
        }),
      ),
    };
  },
});

export const addComment = mutation({
  args: { postId: v.id("posts"), body: v.string() },
  returns: v.id("comments"),
  handler: async (ctx, { postId, body }) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) throw new ConvexError("Sign in to comment.");
    const post = await ctx.db.get(postId);
    if (post === null) throw new ConvexError("This post was deleted.");
    const id = await ctx.db.insert("comments", {
      postId,
      authorId: userId,
      body: cleanText(body, MAX_COMMENT_CHARS, "Comment"),
    });
    await ctx.db.patch(postId, { commentCount: post.commentCount + 1 });
    return id;
  },
});

export const removeComment = mutation({
  args: { commentId: v.id("comments") },
  returns: v.null(),
  handler: async (ctx, { commentId }) => {
    const userId = await getAuthUserId(ctx);
    const comment = await ctx.db.get(commentId);
    if (comment === null) return null;
    if (userId === null || comment.authorId !== userId) {
      throw new ConvexError("You can only delete your own comments.");
    }
    await ctx.db.delete(commentId);
    const post = await ctx.db.get(comment.postId);
    if (post) await ctx.db.patch(post._id, { commentCount: Math.max(0, post.commentCount - 1) });
    return null;
  },
});
