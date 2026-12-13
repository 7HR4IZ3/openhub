import { getAuthUserId } from "@convex-dev/auth/server";
import { paginationOptsValidator } from "convex/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalAction, internalQuery, query } from "./_generated/server";
import { internalMutation } from "./functions";
import { postCounts, postSources, vPostView } from "./model";
import { TRENDING_REPO_DAYS, trendingPosts, trendingRepos, type TrendingCandidate } from "./ranking";
import { toVisibleViews, ViewerRules } from "./visibility";

/**
 * Trending on OpenHub: one list for everyone, recomputed every 30 minutes
 * by a cron and stored, so reading it is cheap. The viewer's own rules
 * (blocks, mutes) are applied when it is read.
 */

/** At most this many recent top-level posts are scanned. */
const SCAN = 3000;
/** Posts per scan page: small, because a post can carry 24,000 characters of code. */
const PAGE = 200;

const vCandidate = v.object({
  id: v.id("posts"),
  createdAt: v.number(),
  reactions: v.number(),
  replies: v.number(),
  reposts: v.number(),
  quotes: v.number(),
  bookmarks: v.number(),
  repo: v.union(v.object({ key: v.string(), owner: v.string(), repo: v.string() }), v.null()),
});

/** One page of recent top-level posts, without removed or held posts or suspended authors. */
export const scan = internalQuery({
  args: { since: v.number(), paginationOpts: paginationOptsValidator },
  returns: v.object({ items: v.array(vCandidate), continueCursor: v.string(), isDone: v.boolean() }),
  handler: async (ctx, { since, paginationOpts }) => {
    const res = await ctx.db
      .query("posts")
      .withIndex("by_top_level", (q) => q.eq("isReply", false).gte("_creationTime", since))
      .order("desc")
      .paginate(paginationOpts);
    const suspended = new Map<Id<"users">, boolean>();
    const items: TrendingCandidate<Id<"posts">>[] = [];
    for (const post of res.page) {
      if (post.removedAt || post.heldAt) continue;
      if (!suspended.has(post.authorId)) {
        const author = await ctx.db.get(post.authorId);
        suspended.set(post.authorId, author === null || !!author.suspendedAt);
      }
      if (suspended.get(post.authorId)) continue;
      items.push(candidate(post));
    }
    return { items, continueCursor: res.continueCursor, isDone: res.isDone };
  },
});

export function candidate(post: Doc<"posts">): TrendingCandidate<Id<"posts">> {
  const counts = postCounts(post);
  const first = postSources(post)[0];
  return {
    id: post._id,
    createdAt: post.createdAt ?? post._creationTime,
    reactions: counts.reactionTotal,
    replies: counts.replyCount,
    reposts: post.repostCount ?? 0,
    quotes: post.quoteCount ?? 0,
    bookmarks: post.bookmarkCount ?? 0,
    repo: post.repoKey && first ? { key: post.repoKey, owner: first.owner, repo: first.repo } : null,
  };
}

/** The cron: scans the last 7 days and stores the new lists. */
export const refresh = internalAction({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const now = Date.now();
    const since = now - TRENDING_REPO_DAYS * 24 * 3_600_000;
    const items: TrendingCandidate<Id<"posts">>[] = [];
    let cursor: string | null = null;
    for (let scanned = 0; scanned < SCAN; scanned += PAGE) {
      const res: { items: TrendingCandidate<Id<"posts">>[]; continueCursor: string; isDone: boolean } =
        await ctx.runQuery(internal.trending.scan, { since, paginationOpts: { numItems: PAGE, cursor } });
      items.push(...res.items);
      if (res.isDone) break;
      cursor = res.continueCursor;
    }
    await ctx.runMutation(internal.trending.replace, {
      posts: trendingPosts(items, now).map(({ id, score }) => ({ postId: id, score })),
      repos: trendingRepos(items, now),
    });
    return null;
  },
});

/** Swaps in the new lists in one transaction. */
export const replace = internalMutation({
  args: {
    posts: v.array(v.object({ postId: v.id("posts"), score: v.number() })),
    repos: v.array(
      v.object({ key: v.string(), owner: v.string(), repo: v.string(), posts: v.number(), score: v.number() }),
    ),
  },
  returns: v.null(),
  handler: async (ctx, { posts, repos }) => {
    for (const row of await ctx.db.query("trending").collect()) await ctx.db.delete(row._id);
    for (const [rank, p] of posts.entries()) {
      await ctx.db.insert("trending", { kind: "post", rank, score: p.score, postId: p.postId });
    }
    for (const [rank, r] of repos.entries()) {
      await ctx.db.insert("trending", {
        kind: "repo",
        rank,
        score: r.score,
        repoKey: r.key,
        owner: r.owner,
        repo: r.repo,
        posts: r.posts,
      });
    }
    return null;
  },
});

const vTrendingRepo = v.object({ owner: v.string(), repo: v.string(), posts: v.number(), score: v.number() });

/** The stored lists, after the viewer's blocks and mutes. */
export const get = query({
  args: {},
  returns: v.object({ posts: v.array(vPostView), repos: v.array(vTrendingRepo) }),
  handler: async (ctx) => {
    const viewerId = await getAuthUserId(ctx);
    const rules = new ViewerRules(ctx, viewerId);
    const postRows = await ctx.db
      .query("trending")
      .withIndex("by_kind_rank", (q) => q.eq("kind", "post"))
      .take(50);
    const docs: Doc<"posts">[] = [];
    for (const row of postRows) {
      const post = row.postId ? await ctx.db.get(row.postId) : null;
      if (post) docs.push(post);
    }
    const posts = await toVisibleViews(ctx, viewerId, docs, { tombstones: false, feed: true }, rules);

    const repoRows = await ctx.db
      .query("trending")
      .withIndex("by_kind_rank", (q) => q.eq("kind", "repo"))
      .take(50);
    const repos = [];
    for (const row of repoRows) {
      if (!row.repoKey || !row.owner || !row.repo) continue;
      if (await rules.mutedRepo(row.repoKey)) continue;
      repos.push({ owner: row.owner, repo: row.repo, posts: row.posts ?? 0, score: row.score });
    }
    return { posts, repos };
  },
});
