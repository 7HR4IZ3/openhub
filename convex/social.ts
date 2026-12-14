import { getAuthUserId } from "@convex-dev/auth/server";
import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import { ConvexError, v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { query, type QueryCtx } from "./_generated/server";
import { mutation } from "./functions";
import { assertActive, requireUser, requireWriter } from "./guards";
import { enforceLimit } from "./limits";
import { toPublicUser, vPostView, vPublicUser } from "./model";
import { OFFERED_REACTIONS, vReactionKind } from "./schema";
import { blockedPair, canSee, toVisibleViews } from "./visibility";

// ---------------------------------------------------------------- reactions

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
    if (kind !== null && !OFFERED_REACTIONS.includes(kind)) throw new ConvexError("That reaction isn't available.");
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

/** Who reacted to a post, optionally only with one kind (then newest first). */
export const reactors = query({
  args: {
    postId: v.id("posts"),
    kind: v.union(vReactionKind, v.null()),
    paginationOpts: paginationOptsValidator,
  },
  returns: paginationResultValidator(v.object({ user: vPublicUser, kind: vReactionKind })),
  handler: async (ctx, { postId, kind, paginationOpts }) => {
    // Who reacted to a post is only shown to someone who may see the post.
    const viewerId = await getAuthUserId(ctx);
    const post = await ctx.db.get(postId);
    if (post === null || post.removedAt || !(await canSee(ctx, viewerId, post))) {
      return { page: [], isDone: true, continueCursor: "" };
    }
    const base = ctx.db.query("reactions");
    const indexed =
      kind === null
        ? base.withIndex("by_post_user", (q) => q.eq("postId", postId))
        : base.withIndex("by_post_kind", (q) => q.eq("postId", postId).eq("kind", kind));
    const page = await indexed.order("desc").paginate(paginationOpts);
    const rows = [];
    for (const r of page.page) {
      const user = await ctx.db.get(r.userId);
      if (!user || user.suspendedAt || (viewerId !== null && (await blockedPair(ctx, viewerId, user._id)))) continue;
      rows.push({ user: toPublicUser(user), kind: r.kind });
    }
    return { ...page, page: rows };
  },
});

// ---------------------------------------------------------------- bookmarks

/** Saves or unsaves a post. Bookmarks are private. */
export const setBookmark = mutation({
  args: { postId: v.id("posts"), saved: v.boolean() },
  returns: v.boolean(),
  handler: async (ctx, { postId, saved }) => {
    const user = await requireWriter(ctx, "save posts");
    const existing = await ctx.db
      .query("bookmarks")
      .withIndex("by_pair", (q) => q.eq("userId", user._id).eq("postId", postId))
      .unique();
    if (!saved) {
      if (existing) await ctx.db.delete(existing._id);
      return false;
    }
    if (existing) return true;
    const post = await ctx.db.get(postId);
    if (post === null || post.removedAt || !(await canSee(ctx, user._id, post))) {
      throw new ConvexError("This post isn't available.");
    }
    await enforceLimit(ctx, user, "react");
    await ctx.db.insert("bookmarks", { userId: user._id, postId });
    return true;
  },
});

/** The viewer's saved posts, most recently saved first. */
export const bookmarks = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(vPostView),
  handler: async (ctx, { paginationOpts }) => {
    const user = await requireUser(ctx, "see your bookmarks");
    const page = await ctx.db
      .query("bookmarks")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .order("desc")
      .paginate(paginationOpts);
    const posts = [];
    for (const b of page.page) {
      const post = await ctx.db.get(b.postId);
      if (post) posts.push(post);
    }
    return { ...page, page: await toVisibleViews(ctx, user._id, posts, { tombstones: false }) };
  },
});

// ---------------------------------------------------------------- reposts

/**
 * Reposts or un-reposts a post. Replies can be reposted; removed posts
 * can't. The trigger keeps `repostCount`, notifies the author and puts the
 * post in the reposter's followers' Following feeds (and takes it out
 * again on undo).
 */
export const setRepost = mutation({
  args: { postId: v.id("posts"), reposted: v.boolean() },
  returns: v.boolean(),
  handler: async (ctx, { postId, reposted }) => {
    // Suspended people may still undo a repost.
    const user = await requireUser(ctx, "repost");
    const existing = await ctx.db
      .query("reposts")
      .withIndex("by_pair", (q) => q.eq("userId", user._id).eq("postId", postId))
      .unique();
    if (!reposted) {
      if (existing) await ctx.db.delete(existing._id);
      return false;
    }
    assertActive(user);
    if (existing) return true;
    const post = await ctx.db.get(postId);
    if (post === null || post.removedAt || !(await canSee(ctx, user._id, post))) {
      throw new ConvexError("This post isn't available.");
    }
    await enforceLimit(ctx, user, "react");
    await ctx.db.insert("reposts", { userId: user._id, postId });
    return true;
  },
});

// ---------------------------------------------------------------- follows

async function followRow(ctx: QueryCtx, followerId: Id<"users">, followeeId: Id<"users">) {
  return await ctx.db
    .query("follows")
    .withIndex("by_pair", (q) => q.eq("followerId", followerId).eq("followeeId", followeeId))
    .unique();
}

export const follow = mutation({
  args: { userId: v.id("users") },
  returns: v.null(),
  handler: async (ctx, { userId }) => {
    const me = await requireWriter(ctx, "follow people");
    if (userId === me._id) throw new ConvexError("You can't follow yourself.");
    const them = await ctx.db.get(userId);
    if (them === null) throw new ConvexError("That account doesn't exist.");
    if (await followRow(ctx, me._id, userId)) return null;
    if (await blockedPair(ctx, me._id, userId)) throw new ConvexError("You can't follow this account.");
    await enforceLimit(ctx, me, "follow");
    await ctx.db.insert("follows", { followerId: me._id, followeeId: userId });
    return null;
  },
});

export const unfollow = mutation({
  args: { userId: v.id("users") },
  returns: v.null(),
  handler: async (ctx, { userId }) => {
    // Suspended people may still unfollow.
    const me = await requireUser(ctx, "unfollow people");
    const row = await followRow(ctx, me._id, userId);
    if (row) await ctx.db.delete(row._id);
    return null;
  },
});

export const vFollowEntry = v.object({ user: vPublicUser, viewerFollows: v.boolean(), isViewer: v.boolean() });

/** People as list entries, without suspended accounts (except the viewer). */
export async function followEntries(ctx: QueryCtx, ids: Id<"users">[]) {
  const viewerId = await getAuthUserId(ctx);
  const entries = [];
  for (const id of ids) {
    const user = await ctx.db.get(id);
    if (user === null || (user.suspendedAt && user._id !== viewerId)) continue;
    entries.push({
      user: toPublicUser(user),
      viewerFollows: viewerId !== null && viewerId !== id && (await followRow(ctx, viewerId, id)) !== null,
      isViewer: viewerId === id,
    });
  }
  return entries;
}

/** People who follow `userId`, most recent first. */
export const followers = query({
  args: { userId: v.id("users"), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(vFollowEntry),
  handler: async (ctx, { userId, paginationOpts }) => {
    const page = await ctx.db
      .query("follows")
      .withIndex("by_followee", (q) => q.eq("followeeId", userId))
      .order("desc")
      .paginate(paginationOpts);
    return {
      ...page,
      page: await followEntries(
        ctx,
        page.page.map((f) => f.followerId),
      ),
    };
  },
});

/** People `userId` follows, most recent first. */
export const following = query({
  args: { userId: v.id("users"), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(vFollowEntry),
  handler: async (ctx, { userId, paginationOpts }) => {
    const page = await ctx.db
      .query("follows")
      .withIndex("by_follower", (q) => q.eq("followerId", userId))
      .order("desc")
      .paginate(paginationOpts);
    return {
      ...page,
      page: await followEntries(
        ctx,
        page.page.map((f) => f.followeeId),
      ),
    };
  },
});
