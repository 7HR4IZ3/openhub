import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { internalMutation } from "./functions";
import { addFeedItem } from "./feedWrite";
import { watchAlert } from "./notify";
import { fanoutPool } from "./pools";
import { blockedPair } from "./visibility";
import { MAX_POST_TAGS } from "../lib/source";

/**
 * Following feeds are written ahead: when a top-level post is created, these
 * jobs (on the `fanout` workpool) add it to the feed of everyone who follows
 * its author, then of everyone who follows its repository, then of everyone
 * who follows one of its topics or its language, 200 readers per job. A repost goes to everyone who follows the reposter the same way. A
 * post reaches each feed once, through whichever came first, and never
 * reaches someone who blocks its author or whom its author blocks.
 */

const BATCH = 200;
const BACKFILL = 20;
const DAY = 24 * 60 * 60 * 1000;
export const FEED_RETENTION_MS = 60 * DAY;

const isTopLevel = (post: Doc<"posts"> | null): post is Doc<"posts"> =>
  post !== null && post.isReply !== true && !post.removedAt;

/** A post's tags in a fixed order, so the tag stage can resume by index. */
async function tagsOf(ctx: MutationCtx, postId: Id<"posts">): Promise<string[]> {
  const rows = await ctx.db
    .query("postTags")
    .withIndex("by_post", (q) => q.eq("postId", postId))
    .take(MAX_POST_TAGS * 2);
  return [...new Set(rows.map((r) => r.tag))].sort();
}

export const fanOutPost = internalMutation({
  args: {
    postId: v.id("posts"),
    stage: v.optional(v.union(v.literal("people"), v.literal("repo"), v.literal("tags"))),
    cursor: v.optional(v.union(v.string(), v.null())),
    /** In the tag stage: which of the post's tags (sorted) is being fanned out. */
    tagIndex: v.optional(v.number()),
  },
  returns: v.null(),
  handler: async (ctx, { postId, stage = "people", cursor = null, tagIndex = 0 }) => {
    const post = await ctx.db.get(postId);
    if (!isTopLevel(post)) return null;
    const at = post._creationTime;
    const next = (args: { stage: "people" | "repo" | "tags"; cursor: string | null; tagIndex?: number }) =>
      fanoutPool.enqueueMutation(ctx, internal.fanout.fanOutPost, { postId, ...args });

    if (stage === "tags") {
      const tags = await tagsOf(ctx, postId);
      const tag = tags[tagIndex];
      if (tag === undefined) return null;
      const page = await ctx.db
        .query("tagFollows")
        .withIndex("by_tag", (q) => q.eq("tag", tag))
        .paginate({ numItems: BATCH, cursor });
      for (const f of page.page) {
        if (await blockedPair(ctx, f.userId, post.authorId)) continue;
        await addFeedItem(ctx, { ownerId: f.userId, postId, reason: "tag", actorId: null, repoKey: null, tag, at });
      }
      if (!page.isDone) await next({ stage, cursor: page.continueCursor, tagIndex });
      else if (tagIndex + 1 < tags.length) await next({ stage, cursor: null, tagIndex: tagIndex + 1 });
      return null;
    }

    if (stage === "people") {
      const page = await ctx.db
        .query("follows")
        .withIndex("by_followee", (q) => q.eq("followeeId", post.authorId))
        .paginate({ numItems: BATCH, cursor });
      for (const f of page.page) {
        if (await blockedPair(ctx, f.followerId, post.authorId)) continue;
        await addFeedItem(ctx, {
          ownerId: f.followerId,
          postId,
          reason: "author",
          actorId: post.authorId,
          repoKey: null,
          at,
        });
      }
      if (!page.isDone) await next({ stage, cursor: page.continueCursor });
      else await next({ stage: post.repoKey ? "repo" : "tags", cursor: null });
      return null;
    }

    if (!post.repoKey) return null;
    const repoKey = post.repoKey;
    const page = await ctx.db
      .query("repoFollows")
      .withIndex("by_repo", (q) => q.eq("repoKey", repoKey))
      .paginate({ numItems: BATCH, cursor });
    for (const f of page.page) {
      if (await blockedPair(ctx, f.userId, post.authorId)) continue;
      await addFeedItem(ctx, { ownerId: f.userId, postId, reason: "repo", actorId: null, repoKey, at });
      await watchAlert(ctx, f.userId, post, repoKey);
    }
    if (!page.isDone) await next({ stage, cursor: page.continueCursor });
    else await next({ stage: "tags", cursor: null });
    return null;
  },
});

async function repostExists(ctx: MutationCtx, userId: Id<"users">, postId: Id<"posts">) {
  const row = await ctx.db
    .query("reposts")
    .withIndex("by_pair", (q) => q.eq("userId", userId).eq("postId", postId))
    .unique();
  return row !== null;
}

/** After a repost: adds the post to the feed of each of the reposter's followers. */
export const fanOutRepost = internalMutation({
  args: {
    postId: v.id("posts"),
    actorId: v.id("users"),
    /** When the repost happened: where it sits in each feed. */
    at: v.number(),
    cursor: v.optional(v.union(v.string(), v.null())),
  },
  returns: v.null(),
  handler: async (ctx, { postId, actorId, at, cursor = null }) => {
    const post = await ctx.db.get(postId);
    // Undone (or the post removed) before this batch ran: nothing more to add.
    if (post === null || post.removedAt || !(await repostExists(ctx, actorId, postId))) return null;
    const page = await ctx.db
      .query("follows")
      .withIndex("by_followee", (q) => q.eq("followeeId", actorId))
      .paginate({ numItems: BATCH, cursor });
    for (const f of page.page) {
      if (await blockedPair(ctx, f.followerId, post.authorId)) continue;
      await addFeedItem(ctx, { ownerId: f.followerId, postId, reason: "repost", actorId, repoKey: null, at });
    }
    if (!page.isDone) {
      await fanoutPool.enqueueMutation(ctx, internal.fanout.fanOutRepost, {
        postId,
        actorId,
        at,
        cursor: page.continueCursor,
      });
    }
    return null;
  },
});

/**
 * After an undone repost: takes out the feed items it added, in batches. A
 * reader who would have the post anyway, because they follow its author or
 * its repository, keeps it under that reason at the post's own time.
 */
export const removeRepost = internalMutation({
  args: { postId: v.id("posts"), actorId: v.id("users") },
  returns: v.null(),
  handler: async (ctx, { postId, actorId }) => {
    // Reposted again since: its items are wanted.
    if (await repostExists(ctx, actorId, postId)) return null;
    const post = await ctx.db.get(postId);
    const rows = await ctx.db
      .query("feedItems")
      .withIndex("by_post_reason_actor", (q) => q.eq("postId", postId).eq("reason", "repost").eq("actorId", actorId))
      .take(BATCH);
    for (const row of rows) {
      const keep = isTopLevel(post) ? await ownReason(ctx, row.ownerId, post) : null;
      if (keep) await ctx.db.patch(row._id, keep);
      else await ctx.db.delete(row._id);
    }
    if (rows.length === BATCH) {
      await fanoutPool.enqueueMutation(ctx, internal.fanout.removeRepost, { postId, actorId });
    }
    return null;
  },
});

/** Why `ownerId` would have `post` in their feed without any repost (or that tag), if they would. */
async function ownReason(ctx: MutationCtx, ownerId: Id<"users">, post: Doc<"posts">) {
  const at = post._creationTime;
  const followsAuthor =
    ownerId === post.authorId ||
    (await ctx.db
      .query("follows")
      .withIndex("by_pair", (q) => q.eq("followerId", ownerId).eq("followeeId", post.authorId))
      .unique()) !== null;
  if (followsAuthor) return { reason: "author" as const, actorId: post.authorId, repoKey: null, tag: null, at };
  const repoKey = post.repoKey;
  if (repoKey) {
    const followsRepo = await ctx.db
      .query("repoFollows")
      .withIndex("by_pair", (q) => q.eq("userId", ownerId).eq("repoKey", repoKey))
      .unique();
    if (followsRepo) return { reason: "repo" as const, actorId: null, repoKey, tag: null, at };
  }
  for (const tag of await tagsOf(ctx, post._id)) {
    const followsTag = await ctx.db
      .query("tagFollows")
      .withIndex("by_pair", (q) => q.eq("userId", ownerId).eq("tag", tag))
      .unique();
    if (followsTag) return { reason: "tag" as const, actorId: null, repoKey: null, tag, at };
  }
  return null;
}

/** After following a topic or language: its 20 latest posts. */
export const backfillTag = internalMutation({
  args: { ownerId: v.id("users"), tag: v.string() },
  returns: v.null(),
  handler: async (ctx, { ownerId, tag }) => {
    const rows = await ctx.db
      .query("postTags")
      .withIndex("by_tag", (q) => q.eq("tag", tag))
      .order("desc")
      .take(BACKFILL);
    for (const row of rows) {
      const p = await ctx.db.get(row.postId);
      if (!isTopLevel(p) || p.heldAt) continue;
      if (await blockedPair(ctx, ownerId, p.authorId)) continue;
      await addFeedItem(ctx, {
        ownerId,
        postId: p._id,
        reason: "tag",
        actorId: null,
        repoKey: null,
        tag,
        at: p._creationTime,
      });
    }
    return null;
  },
});

/**
 * After unfollowing a topic or language: takes out what it added, in
 * batches. A post the reader would have anyway (its author, repository or
 * another followed tag) stays under that reason.
 */
export const removeTag = internalMutation({
  args: { ownerId: v.id("users"), tag: v.string() },
  returns: v.null(),
  handler: async (ctx, { ownerId, tag }) => {
    const again = await ctx.db
      .query("tagFollows")
      .withIndex("by_pair", (q) => q.eq("userId", ownerId).eq("tag", tag))
      .unique();
    if (again) return null;
    const rows = await ctx.db
      .query("feedItems")
      .withIndex("by_owner_tag", (q) => q.eq("ownerId", ownerId).eq("tag", tag))
      .take(BATCH);
    for (const row of rows) {
      const post = await ctx.db.get(row.postId);
      const keep = isTopLevel(post) ? await ownReason(ctx, ownerId, post) : null;
      if (keep) await ctx.db.patch(row._id, keep);
      else await ctx.db.delete(row._id);
    }
    if (rows.length === BATCH) await fanoutPool.enqueueMutation(ctx, internal.fanout.removeTag, { ownerId, tag });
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
        await addFeedItem(ctx, {
          ownerId,
          postId: p._id,
          reason: "author",
          actorId: authorId,
          repoKey: null,
          at: p._creationTime,
        });
      }
    }
    if (repoKey) {
      const posts = await ctx.db
        .query("posts")
        .withIndex("by_repo_kind", (q) => q.eq("repoKey", repoKey).lte("isReply", false))
        .order("desc")
        .take(BACKFILL);
      for (const p of posts.filter(isTopLevel)) {
        if (await blockedPair(ctx, ownerId, p.authorId)) continue;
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
