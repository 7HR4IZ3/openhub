import { Triggers } from "convex-helpers/server/triggers";
import { internal } from "./_generated/api";
import type { DataModel, Doc, Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { emptyReactionCounts } from "./model";
import { fanoutPool } from "./pools";

/**
 * Denormalised counts and side effects, run in the same transaction as the
 * write that causes them. Count patches go through `innerDb` so they don't
 * fire the posts trigger again.
 */
export const triggers = new Triggers<DataModel>();

type TriggerCtx = MutationCtx & { innerDb: MutationCtx["db"] };
type Counter = "replyCount" | "quoteCount";

async function bump(ctx: TriggerCtx, postId: Id<"posts">, field: Counter, by: 1 | -1): Promise<Doc<"posts"> | null> {
  const post = await ctx.db.get(postId);
  if (post === null) return null;
  // Counts start from the v3 fields only: the migrations add v2 likes and
  // comments through these same triggers.
  const next = Math.max(0, (post[field] ?? 0) + by);
  await ctx.innerDb.patch(postId, { [field]: next });
  return { ...post, [field]: next };
}

triggers.register("posts", async (ctx, change) => {
  if (change.operation === "insert") {
    const post = change.newDoc;
    if (post.replyToId) await bump(ctx, post.replyToId, "replyCount", 1);
    if (post.quoteOfId) await bump(ctx, post.quoteOfId, "quoteCount", 1);
    if (post.isReply === false) {
      await fanoutPool.enqueueMutation(ctx, internal.fanout.fanOutPost, { postId: change.id });
    }
  } else if (change.operation === "delete") {
    const post = change.oldDoc;
    if (post.replyToId) {
      const parent = await bump(ctx, post.replyToId, "replyCount", -1);
      // A tombstone has no reason to stay once its last reply is gone.
      if (parent?.removedReason === "author" && parent.replyCount === 0) await ctx.db.delete(parent._id);
    }
    if (post.quoteOfId) await bump(ctx, post.quoteOfId, "quoteCount", -1);
    await ctx.scheduler.runAfter(0, internal.posts.deleteChildren, { postId: change.id });
  }
});

triggers.register("reactions", async (ctx, change) => {
  const postId = change.newDoc?.postId ?? change.oldDoc!.postId;
  const post = await ctx.db.get(postId);
  if (post === null) return;
  const counts = { ...emptyReactionCounts(), ...post.reactionCounts };
  let total = post.reactionTotal ?? 0;
  if (change.oldDoc) {
    counts[change.oldDoc.kind] = Math.max(0, counts[change.oldDoc.kind] - 1);
    total -= 1;
  }
  if (change.newDoc) {
    counts[change.newDoc.kind] += 1;
    total += 1;
  }
  await ctx.innerDb.patch(postId, { reactionCounts: counts, reactionTotal: Math.max(0, total) });
});
