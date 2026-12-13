import type { Doc, Id } from "./_generated/dataModel";
import type { QueryCtx } from "./_generated/server";
import { postCounts, postSources, toPublicUser, type PostView, type QuotedPost } from "./model";

/**
 * The one place that decides who sees which post. Every query that returns
 * posts goes through `toVisibleViews`.
 *
 * Phase 0 rules:
 * - A removed post (deleted by its author while it has replies, or removed
 *   by moderators) is a tombstone: hidden from lists, shown in threads.
 * - A suspended author's posts are hidden from everyone but the author.
 * - A quote post shows what it quotes only if that post passes these rules
 *   too, and isn't removed; otherwise "This post is unavailable".
 *
 * Phase 1 adds blocks and mutes here.
 */

export type ViewMode = {
  /** Show removed posts as tombstones (threads) rather than dropping them (lists). */
  tombstones: boolean;
};

type Cache = Map<Id<"users">, Doc<"users"> | null>;

async function loadUser(ctx: QueryCtx, cache: Cache, id: Id<"users">) {
  if (!cache.has(id)) cache.set(id, await ctx.db.get(id));
  return cache.get(id) ?? null;
}

function hiddenAuthor(author: Doc<"users"> | null, viewerId: Id<"users"> | null) {
  return author !== null && !!author.suspendedAt && author._id !== viewerId;
}

/** Whether `viewerId` may see `post` at all (as content or as a tombstone). */
export async function canSee(
  ctx: QueryCtx,
  viewerId: Id<"users"> | null,
  post: Doc<"posts">,
): Promise<boolean> {
  const author = await ctx.db.get(post.authorId);
  return !hiddenAuthor(author, viewerId);
}

/** Filters `posts` for `viewerId` and turns them into views, in order. */
export async function toVisibleViews(
  ctx: QueryCtx,
  viewerId: Id<"users"> | null,
  posts: Doc<"posts">[],
  mode: ViewMode,
): Promise<PostView[]> {
  const cache: Cache = new Map();
  const views: PostView[] = [];
  for (const post of posts) {
    if (post.removedAt && !mode.tombstones) continue;
    const author = await loadUser(ctx, cache, post.authorId);
    if (hiddenAuthor(author, viewerId)) continue;
    views.push(await buildView(ctx, cache, viewerId, post, author));
  }
  return views;
}

async function buildView(
  ctx: QueryCtx,
  cache: Cache,
  viewerId: Id<"users"> | null,
  post: Doc<"posts">,
  author: Doc<"users"> | null,
): Promise<PostView> {
  const replyToId = post.replyToId ?? null;
  let replyToLogin: string | null = null;
  if (replyToId) {
    const parent = await ctx.db.get(replyToId);
    const parentAuthor = parent && !parent.removedAt ? await loadUser(ctx, cache, parent.authorId) : null;
    replyToLogin = parentAuthor?.login ?? null;
  }
  const reaction =
    viewerId === null
      ? null
      : await ctx.db
          .query("reactions")
          .withIndex("by_post_user", (q) => q.eq("postId", post._id).eq("userId", viewerId))
          .unique();
  const bookmark =
    viewerId === null
      ? null
      : await ctx.db
          .query("bookmarks")
          .withIndex("by_pair", (q) => q.eq("userId", viewerId).eq("postId", post._id))
          .unique();
  const repost =
    viewerId === null
      ? null
      : await ctx.db
          .query("reposts")
          .withIndex("by_pair", (q) => q.eq("userId", viewerId).eq("postId", post._id))
          .unique();
  const removed = post.removedAt ? (post.removedReason ?? "author") : null;
  const quoted = post.quoteOfId && !removed ? await quotedView(ctx, cache, viewerId, post.quoteOfId) : null;
  return {
    _id: post._id,
    createdAt: post.createdAt ?? post._creationTime,
    body: removed ? "" : post.body,
    sources: removed ? [] : postSources(post),
    isReply: post.isReply ?? false,
    replyToId,
    rootId: post.rootId ?? null,
    replyToLogin,
    ...postCounts(post),
    quoted,
    author: removed || author === null ? null : toPublicUser(author),
    viewerReaction: reaction?.kind ?? null,
    viewerBookmarked: bookmark !== null,
    viewerReposted: repost !== null,
    viewerIsAuthor: viewerId === post.authorId,
    removed,
  };
}

/** The compact form of the post a quote post quotes, if the viewer may see it. */
async function quotedView(
  ctx: QueryCtx,
  cache: Cache,
  viewerId: Id<"users"> | null,
  quoteOfId: Id<"posts">,
): Promise<QuotedPost> {
  const post = await ctx.db.get(quoteOfId);
  if (post === null || post.removedAt) return { available: false };
  const author = await loadUser(ctx, cache, post.authorId);
  if (author === null || hiddenAuthor(author, viewerId)) return { available: false };
  return {
    available: true,
    _id: post._id,
    createdAt: post.createdAt ?? post._creationTime,
    body: post.body,
    sources: postSources(post),
    author: toPublicUser(author),
    isReply: post.isReply ?? false,
  };
}
