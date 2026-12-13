import { ConvexError, v } from "convex/values";
import { internalMutation, mutation } from "./functions";
import { requireWriter } from "./guards";
import { canSee } from "./visibility";

/**
 * Votes in a poll, once. The vote can't be changed. The `pollVotes`
 * trigger keeps the post's counts.
 */
export const vote = mutation({
  args: { postId: v.id("posts"), option: v.number() },
  returns: v.null(),
  handler: async (ctx, { postId, option }) => {
    const user = await requireWriter(ctx, "vote");
    const post = await ctx.db.get(postId);
    if (post === null || post.removedAt || post.heldAt || !post.poll || !(await canSee(ctx, user._id, post))) {
      throw new ConvexError("That poll isn't available.");
    }
    if (post.authorId === user._id) throw new ConvexError("You can't vote in your own poll.");
    if (post.poll.closed || Date.now() >= post.poll.closesAt) throw new ConvexError("This poll has closed.");
    if (!Number.isInteger(option) || option < 0 || option >= post.poll.options.length) {
      throw new ConvexError("That isn't one of the options.");
    }
    const existing = await ctx.db
      .query("pollVotes")
      .withIndex("by_post_user", (q) => q.eq("postId", postId).eq("userId", user._id))
      .unique();
    if (existing) throw new ConvexError("You've already voted.");
    await ctx.db.insert("pollVotes", { postId, userId: user._id, option });
    return null;
  },
});

/** Marks a poll closed at its closing time, so every open page shows the results. */
export const close = internalMutation({
  args: { postId: v.id("posts") },
  returns: v.null(),
  handler: async (ctx, { postId }) => {
    const post = await ctx.db.get(postId);
    if (post?.poll && !post.poll.closed) await ctx.db.patch(postId, { poll: { ...post.poll, closed: true } });
    return null;
  },
});
