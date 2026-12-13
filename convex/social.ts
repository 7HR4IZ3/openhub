import { ConvexError, v } from "convex/values";
import { mutation } from "./functions";
import { requireWriter } from "./guards";
import { enforceLimit } from "./limits";
import { vReactionKind } from "./schema";
import { canSee } from "./visibility";

/**
 * Sets the viewer's reaction to a post: one per person, so a new kind
 * replaces the old one, and `null` removes it. Triggers keep the post's
 * `reactionCounts` and `reactionTotal` exact.
 */
export const react = mutation({
  args: { postId: v.id("posts"), kind: v.union(vReactionKind, v.null()) },
  returns: v.union(vReactionKind, v.null()),
  handler: async (ctx, { postId, kind }) => {
    const user = await requireWriter(ctx, "react to posts");
    const post = await ctx.db.get(postId);
    if (post === null || post.removedAt || !(await canSee(ctx, user._id, post))) {
      throw new ConvexError("This post isn't available.");
    }
    const existing = await ctx.db
      .query("reactions")
      .withIndex("by_post_user", (q) => q.eq("postId", postId).eq("userId", user._id))
      .unique();
    if ((existing?.kind ?? null) === kind) return kind;
    await enforceLimit(ctx, user, "react");
    if (kind === null) {
      if (existing) await ctx.db.delete(existing._id);
    } else if (existing) {
      await ctx.db.patch(existing._id, { kind });
    } else {
      await ctx.db.insert("reactions", { postId, userId: user._id, kind });
    }
    return kind;
  },
});
