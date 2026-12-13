import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { MAX_POST_TAGS } from "../lib/source";

/*
 * Writes a post's tags. Kept apart from `tags.ts` so the posts trigger can
 * use it without importing the wrapped mutations.
 */

/** Tags a new top-level post with its repository's tags. Called by the posts trigger. */
export async function addPostTags(ctx: Pick<MutationCtx, "db">, postId: Id<"posts">, post: Doc<"posts">) {
  if (post.isReply === true || !post.repoKey) return;
  const key = post.repoKey;
  const row = await ctx.db
    .query("repoTags")
    .withIndex("by_repo", (q) => q.eq("repoKey", key))
    .unique();
  const at = post.createdAt ?? post._creationTime;
  for (const tag of (row?.tags ?? []).slice(0, MAX_POST_TAGS)) {
    await ctx.db.insert("postTags", { tag, postId, at });
  }
}

export async function deletePostTags(ctx: Pick<MutationCtx, "db">, postId: Id<"posts">) {
  const rows = await ctx.db
    .query("postTags")
    .withIndex("by_post", (q) => q.eq("postId", postId))
    .take(MAX_POST_TAGS * 2);
  for (const row of rows) await ctx.db.delete(row._id);
}
