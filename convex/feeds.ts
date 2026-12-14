import { getAuthUserId } from "@convex-dev/auth/server";
import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { query } from "./_generated/server";
import { requireUser } from "./guards";
import { postCounts, vPostView } from "./model";
import { BUCKET_MS, bucketOf, score, WINDOW_HOURS } from "./ranking";
import { toVisibleViews, ViewerRules } from "./visibility";
import { MAX_POST_TAGS, MAX_TAG_FOLLOWS, repoKey } from "../lib/source";

const HOUR = 60 * 60 * 1000;
/** Home feeds apply the viewer's mutes. */
const FEED = { tombstones: false, feed: true };

const vFeedEntry = v.object({
  post: vPostView,
  reason: v.union(v.literal("author"), v.literal("repo"), v.literal("repost"), v.literal("tag")),
  /** Who reposted it, for "↻ @login reposted". */
  actorLogin: v.union(v.string(), v.null()),
  /** The followed repository it came through, as "owner/repo". */
  repo: v.union(v.string(), v.null()),
  /** The followed topic or language it came through (`t:rust`). */
  tag: v.union(v.string(), v.null()),
});

/** The viewer's Following feed: people, repositories, topics and languages they follow, newest first. */
export const following = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(vFeedEntry),
  handler: async (ctx, { paginationOpts }) => {
    const viewer = await requireUser(ctx, "see your Following feed");
    const page = await ctx.db
      .query("feedItems")
      .withIndex("by_owner", (q) => q.eq("ownerId", viewer._id))
      .order("desc")
      .paginate(paginationOpts);
    const rules = new ViewerRules(ctx, viewer._id);
    const entries = [];
    for (const item of page.page) {
      const post = await ctx.db.get(item.postId);
      if (post === null) continue;
      const actor = item.reason === "repost" && item.actorId ? await rules.user(item.actorId) : null;
      // A repost by someone muted, blocked or suspended doesn't show either.
      if (actor && (actor.suspendedAt || (await rules.blocked(actor._id)) || (await rules.mutedUser(actor._id)))) {
        continue;
      }
      const [view] = await toVisibleViews(ctx, viewer._id, [post], FEED, rules);
      if (!view) continue;
      const source = view.sources[0];
      entries.push({
        post: view,
        reason: item.reason,
        actorLogin: actor?.login ?? null,
        repo: item.reason === "repo" && source ? `${source.owner}/${source.repo}` : null,
        tag: item.reason === "tag" ? (item.tag ?? null) : null,
      });
    }
    return { ...page, page: entries };
  },
});

const MAX_CANDIDATES = 300;
const MIN_FRESH = 60;
const MAX_LIMIT = 100;

/**
 * "For you": recent top-level posts ranked by `convex/ranking.ts`. The
 * client sends `bucket` (now, rounded to 10 minutes) so the result is cached
 * and stable while scrolling, and asks for more by raising `limit`. When the
 * last 72 hours are quiet, older posts fill in.
 */
export const forYou = query({
  args: { bucket: v.number(), limit: v.number() },
  returns: v.object({ posts: v.array(vPostView), hasMore: v.boolean() }),
  handler: async (ctx, { bucket, limit }) => {
    const viewerId = await getAuthUserId(ctx);
    const serverNow = Date.now();
    // Accept the client's bucket only if it is close to the server's clock.
    const now = Math.abs(bucket - serverNow) <= HOUR ? bucketOf(bucket) + BUCKET_MS : serverNow;
    const take = Math.max(1, Math.min(MAX_LIMIT, Math.floor(limit)));

    let candidates = await ctx.db
      .query("posts")
      .withIndex("by_top_level", (q) => q.eq("isReply", false).gte("_creationTime", now - WINDOW_HOURS * HOUR))
      .order("desc")
      .take(MAX_CANDIDATES);
    if (candidates.length < MIN_FRESH) {
      candidates = await ctx.db
        .query("posts")
        .withIndex("by_top_level", (q) => q.lte("isReply", false))
        .order("desc")
        .take(MAX_CANDIDATES);
    }
    candidates = candidates.filter((p) => !p.removedAt && p._creationTime <= now);
    // Drop what the viewer can't see or has muted before ranking, so a page is never short.
    const rules = new ViewerRules(ctx, viewerId);
    const allowed = [];
    for (const post of candidates) {
      if ((await rules.canSee(post)) && !(await rules.muted(post))) allowed.push(post);
    }
    candidates = allowed;

    // The viewer's followed topics and languages, read once (at most 100).
    const followedTags =
      viewerId === null
        ? new Set<string>()
        : new Set(
            (
              await ctx.db
                .query("tagFollows")
                .withIndex("by_user", (q) => q.eq("userId", viewerId))
                .take(MAX_TAG_FOLLOWS)
            ).map((f) => f.tag),
          );
    // Repositories the viewer starred on GitHub (F55), read once.
    const starred = new Set<string>();
    if (viewerId !== null) {
      const row = await ctx.db
        .query("githubImports")
        .withIndex("by_user", (q) => q.eq("userId", viewerId))
        .unique();
      for (const name of row?.starred ?? []) {
        const [owner, repo] = name.split("/");
        if (owner && repo) starred.add(repoKey(owner, repo));
      }
    }
    const follows = new Map<Id<"users">, boolean>();
    const repoFollows = new Map<string, boolean>();
    const scored: { post: Doc<"posts">; value: number }[] = [];
    for (const post of candidates) {
      let followsAuthor = false;
      let followsRepo = false;
      let followsTag = false;
      let engaged = false;
      if (viewerId !== null) {
        if (!follows.has(post.authorId)) {
          const row = await ctx.db
            .query("follows")
            .withIndex("by_pair", (q) => q.eq("followerId", viewerId).eq("followeeId", post.authorId))
            .unique();
          follows.set(post.authorId, row !== null);
        }
        followsAuthor = follows.get(post.authorId)!;
        const key = post.repoKey;
        if (key) {
          if (!repoFollows.has(key)) {
            const row = await ctx.db
              .query("repoFollows")
              .withIndex("by_pair", (q) => q.eq("userId", viewerId).eq("repoKey", key))
              .unique();
            repoFollows.set(key, row !== null);
          }
          followsRepo = repoFollows.get(key)!;
        }
        if (followedTags.size > 0) {
          const tags = await ctx.db
            .query("postTags")
            .withIndex("by_post", (q) => q.eq("postId", post._id))
            .take(MAX_POST_TAGS);
          followsTag = tags.some((t) => followedTags.has(t.tag));
        }
        engaged =
          post.authorId === viewerId ||
          (await ctx.db
            .query("reactions")
            .withIndex("by_post_user", (q) => q.eq("postId", post._id).eq("userId", viewerId))
            .unique()) !== null;
      }
      const counts = postCounts(post);
      scored.push({
        post,
        value: score({
          reactions: counts.reactionTotal,
          replies: counts.replyCount,
          reposts: post.repostCount ?? 0,
          quotes: post.quoteCount ?? 0,
          bookmarks: post.bookmarkCount ?? 0,
          ageHours: (now - post._creationTime) / HOUR,
          followsAuthor,
          followsRepo,
          starredRepo: post.repoKey !== null && starred.has(post.repoKey),
          followsTag,
          engaged,
        }),
      });
    }
    scored.sort((a, b) => b.value - a.value || b.post._creationTime - a.post._creationTime);
    const posts = await toVisibleViews(
      ctx,
      viewerId,
      scored.slice(0, take).map((s) => s.post),
      FEED,
      rules,
    );
    return { posts, hasMore: scored.length > take };
  },
});
