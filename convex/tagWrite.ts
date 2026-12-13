import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { MAX_POST_TAGS, postTagsFrom } from "../lib/source";

/*
 * Writes a post's tags. Kept apart from `tags.ts` so the posts trigger can
 * use it without importing the wrapped mutations.
 */

/**
 * Tags a top-level post with its repository's tags, then its hashtags.
 * Called by the posts trigger, and again after an edit.
 */
export async function addPostTags(ctx: Pick<MutationCtx, "db">, postId: Id<"posts">, post: Doc<"posts">) {
  if (post.isReply === true) return;
  const key = post.repoKey;
  const row = key
    ? await ctx.db
        .query("repoTags")
        .withIndex("by_repo", (q) => q.eq("repoKey", key))
        .unique()
    : null;
  const at = post.createdAt ?? post._creationTime;
  for (const tag of postTagsFrom(row?.tags ?? [], post.body)) {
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
