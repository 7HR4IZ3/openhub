import { ShardedCounter } from "@convex-dev/sharded-counter";
import { getAuthUserId } from "@convex-dev/auth/server";
import { ConvexError, v } from "convex/values";
import { components } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { env, query, type MutationCtx } from "./_generated/server";
import { mutation } from "./functions";
import { sameSecret } from "./githubTokens";
import { rateLimiter } from "./limits";
import { viewBatch } from "../lib/views";

/*
 * View counts for authors (F25). Views are a hot number on popular posts,
 * so they live in a sharded counter keyed by post. Only the author can read
 * a post's count; it is never part of a post's public view, embed, image or
 * feed. Your own views, and views of held or removed posts, don't count.
 */

export const viewCounter = new ShardedCounter(components.shardedCounter, { defaultShards: 4 });

async function count(ctx: MutationCtx, viewerId: Id<"users"> | null, ids: string[]): Promise<number> {
  let counted = 0;
  for (const raw of viewBatch(ids)) {
    const postId = ctx.db.normalizeId("posts", raw);
    if (postId === null) continue;
    const post = await ctx.db.get(postId);
    if (post === null || post.removedAt || post.heldAt || post.authorId === viewerId) continue;
    await viewCounter.inc(ctx, postId);
    counted += 1;
  }
  return counted;
}

/** A signed-in reader's batch of posts seen. Returns how many counted; a batch over the rate limit counts none. */
export const record = mutation({
  args: { ids: v.array(v.string()) },
  returns: v.number(),
  handler: async (ctx, { ids }) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) return 0;
    const { ok } = await rateLimiter.limit(ctx, "views", { key: userId });
    if (!ok) return 0;
    return await count(ctx, userId, ids);
  },
});

/**
 * A signed-out reader's batch, sent by the Next.js route with
 * `OPENHUB_SERVER_SECRET` and a hash of the reader's address, so each
 * address has its own rate limit. Browsers can't call it.
 */
export const recordAnonymous = mutation({
  args: { secret: v.string(), visitor: v.string(), ids: v.array(v.string()) },
  returns: v.number(),
  handler: async (ctx, { secret, visitor, ids }) => {
    const expected = env.OPENHUB_SERVER_SECRET;
    if (!expected || !sameSecret(secret, expected)) throw new ConvexError("Not allowed.");
    const { ok } = await rateLimiter.limit(ctx, "views", { key: `visitor:${visitor.slice(0, 64)}` });
    if (!ok) return 0;
    return await count(ctx, null, ids);
  },
});

/** How many times a post was seen: for its author only, null for anyone else. */
export const forPost = query({
  args: { postId: v.id("posts") },
  returns: v.union(v.number(), v.null()),
  handler: async (ctx, { postId }) => {
    const userId = await getAuthUserId(ctx);
    const post = await ctx.db.get(postId);
    if (userId === null || post === null || post.authorId !== userId) return null;
    return await viewCounter.count(ctx, postId);
  },
});
