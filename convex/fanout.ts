import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { internalMutation } from "./functions";
import { addFeedItem } from "./feedWrite";
import { fanoutPool } from "./pools";

/**
 * Following feeds are written ahead: when a top-level post is created, these
 * jobs (on the `fanout` workpool) add it to the feed of everyone who follows
 * its author, then of everyone who follows its repository, 200 readers per
 * job. A post reaches each feed once.
 */

const BATCH = 200;
const BACKFILL = 20;
const DAY = 24 * 60 * 60 * 1000;
export const FEED_RETENTION_MS = 60 * DAY;

const isTopLevel = (post: Doc<"posts"> | null): post is Doc<"posts"> =>
  post !== null && post.isReply !== true && !post.removedAt;

export const fanOutPost = internalMutation({
  args: {
    postId: v.id("posts"),
    stage: v.optional(v.union(v.literal("people"), v.literal("repo"))),
    cursor: v.optional(v.union(v.string(), v.null())),
  },
  returns: v.null(),
  handler: async (ctx, { postId, stage = "people", cursor = null }) => {
    const post = await ctx.db.get(postId);
    if (!isTopLevel(post)) return null;
    const at = post._creationTime;

    if (stage === "people") {
      const page = await ctx.db
        .query("follows")
        .withIndex("by_followee", (q) => q.eq("followeeId", post.authorId))
        .paginate({ numItems: BATCH, cursor });
      for (const f of page.page) {
        await addFeedItem(ctx, { ownerId: f.followerId, postId, reason: "author", actorId: post.authorId, repoKey: null, at });
      }
      if (!page.isDone) {
        await fanoutPool.enqueueMutation(ctx, internal.fanout.fanOutPost, { postId, stage, cursor: page.continueCursor });
      } else if (post.repoKey) {
        await fanoutPool.enqueueMutation(ctx, internal.fanout.fanOutPost, { postId, stage: "repo", cursor: null });
      }
      return null;
    }

    if (!post.repoKey) return null;
    const repoKey = post.repoKey;
    const page = await ctx.db
      .query("repoFollows")
      .withIndex("by_repo", (q) => q.eq("repoKey", repoKey))
      .paginate({ numItems: BATCH, cursor });
    for (const f of page.page) {
      await addFeedItem(ctx, { ownerId: f.userId, postId, reason: "repo", actorId: null, repoKey, at });
    }
    if (!page.isDone) {
      await fanoutPool.enqueueMutation(ctx, internal.fanout.fanOutPost, { postId, stage, cursor: page.continueCursor });
    }
    return null;
  },
});

/** After a follow: the followed person's or repository's 20 latest posts. */
export const backfill = internalMutation({
  args: {
    ownerId: v.id("users"),
    authorId: v.union(v.id("users"), v.null()),
    repoKey: v.union(v.string(), v.null()),
  },
  returns: v.null(),
  handler: async (ctx, { ownerId, authorId, repoKey }) => {
    if (authorId) {
      const posts = await ctx.db
        .query("posts")
        .withIndex("by_author_kind", (q) => q.eq("authorId", authorId).lte("isReply", false))
        .order("desc")
        .take(BACKFILL);
      for (const p of posts.filter(isTopLevel)) {
        await addFeedItem(ctx, { ownerId, postId: p._id, reason: "author", actorId: authorId, repoKey: null, at: p._creationTime });
      }
    }
    if (repoKey) {
      const posts = await ctx.db
        .query("posts")
        .withIndex("by_repo_kind", (q) => q.eq("repoKey", repoKey).lte("isReply", false))
        .order("desc")
        .take(BACKFILL);
      for (const p of posts.filter(isTopLevel)) {
        await addFeedItem(ctx, { ownerId, postId: p._id, reason: "repo", actorId: null, repoKey, at: p._creationTime });
      }
    }
    return null;
  },
});

/** After an unfollow: drops what that person (or repository) put in the reader's feed. */
export const removeFrom = internalMutation({
  args: {
    ownerId: v.id("users"),
    actorId: v.union(v.id("users"), v.null()),
    repoKey: v.union(v.string(), v.null()),
  },
  returns: v.null(),
  handler: async (ctx, { ownerId, actorId, repoKey }) => {
    const rows = actorId
      ? await ctx.db
          .query("feedItems")
          .withIndex("by_owner_actor", (q) => q.eq("ownerId", ownerId).eq("actorId", actorId))
          .take(BATCH)
      : repoKey
        ? await ctx.db
            .query("feedItems")
            .withIndex("by_owner_repo", (q) => q.eq("ownerId", ownerId).eq("repoKey", repoKey))
            .take(BATCH)
        : [];
    for (const row of rows) await ctx.db.delete(row._id);
    if (rows.length === BATCH) {
      await fanoutPool.enqueueMutation(ctx, internal.fanout.removeFrom, { ownerId, actorId, repoKey });
    }
    return null;
  },
});

/** Daily: drops feed items written more than 60 days ago. */
export const prune = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const cutoff = Date.now() - FEED_RETENTION_MS;
    const rows = await ctx.db
      .query("feedItems")
      .withIndex("by_creation_time", (q) => q.lt("_creationTime", cutoff))
      .take(500);
    for (const row of rows) await ctx.db.delete(row._id);
    if (rows.length === 500) await ctx.scheduler.runAfter(0, internal.fanout.prune, {});
    return null;
  },
});

