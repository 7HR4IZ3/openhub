import type { Doc } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";

// Kept apart from fanout.ts, which defines functions: the triggers import
// this, and functions.ts imports the triggers.

export type FeedItemInput = Omit<Doc<"feedItems">, "_id" | "_creationTime">;

/** Adds `item` unless that reader already has the post. */
export async function addFeedItem(ctx: MutationCtx, item: FeedItemInput): Promise<void> {
  const existing = await ctx.db
    .query("feedItems")
    .withIndex("by_owner_post", (q) => q.eq("ownerId", item.ownerId).eq("postId", item.postId))
    .first();
  if (existing === null) await ctx.db.insert("feedItems", item);
}

