import { getAuthUserId } from "@convex-dev/auth/server";
import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalAction, internalQuery, query, type QueryCtx } from "./_generated/server";
import { internalMutation, mutation } from "./functions";
import { requireUser, requireWriter } from "./guards";
import { enforceLimit } from "./limits";
import { fetchRepoMeta } from "./github";
import { postSources, vPostView } from "./model";
import { addPostTags, deletePostTags } from "./tagWrite";
import { canSee, toVisibleViews, ViewerRules } from "./visibility";
import { TAG_DAYS, TAG_PEOPLE, TAG_REPOS, TAG_TOP_POSTS, tagRanks, type TagCandidate } from "./ranking";
import { personEntries, vPersonEntry } from "./repos";
import { candidate } from "./trending";
import { MAX_POST_TAGS, MAX_TAG_FOLLOWS, parseTag, repoKey, repoTagsFrom } from "../lib/source";

/**
 * Topic and language tags (`t:<topic>`, `l:<language>`). When a post quotes
 * code, `fetchSources` saves the repository's GitHub topics and language in
 * `repoTags`; the posts trigger then tags the new top-level post with its
 * first repository's tags, and removes them when the post is deleted.
 */

const LIST = { tombstones: false };
/** The window for a tag page's "recent posts" count, and how far it counts. */
const RECENT_MS = 30 * 24 * 3_600_000;
const RECENT_MAX = 1000;

export const saveRepoTags = internalMutation({
  args: { repos: v.array(v.object({ repoKey: v.string(), tags: v.array(v.string()) })) },
  returns: v.null(),
  handler: async (ctx, { repos }) => {
    for (const r of repos) {
      const tags = r.tags.filter((t) => parseTag(t) !== null).slice(0, MAX_POST_TAGS);
      const row = await ctx.db
        .query("repoTags")
        .withIndex("by_repo", (q) => q.eq("repoKey", r.repoKey))
        .unique();
      if (row) await ctx.db.patch(row._id, { tags, fetchedAt: Date.now() });
      else await ctx.db.insert("repoTags", { repoKey: r.repoKey, tags, fetchedAt: Date.now() });
    }
    return null;
  },
});

/** Posts with a tag, newest first. */
export const posts = query({
  args: { tag: v.string(), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(vPostView),
  handler: async (ctx, { tag, paginationOpts }) => {
    const viewerId = await getAuthUserId(ctx);
    const page = await ctx.db
      .query("postTags")
      .withIndex("by_tag", (q) => q.eq("tag", tag))
      .order("desc")
      .paginate(paginationOpts);
    const docs: Doc<"posts">[] = [];
    for (const row of page.page) {
      const post = await ctx.db.get(row.postId);
      if (post) docs.push(post);
    }
    return { ...page, page: await toVisibleViews(ctx, viewerId, docs, LIST) };
  },
});

/** How many posts a tag has had in the last 30 days (counted up to 1,000). */
export const summary = query({
  args: { tag: v.string() },
  returns: v.object({ recent: v.number(), capped: v.boolean() }),
  handler: async (ctx, { tag }) => {
    const rows = await ctx.db
      .query("postTags")
      .withIndex("by_tag", (q) => q.eq("tag", tag).gte("at", Date.now() - RECENT_MS))
      .take(RECENT_MAX);
    return { recent: rows.length, capped: rows.length === RECENT_MAX };
  },
});

/** A post's tags, for chips on its page. */
export const forPost = query({
  args: { postId: v.id("posts") },
  returns: v.array(v.string()),
  handler: async (ctx, { postId }) => {
    const post = await ctx.db.get(postId);
    if (post === null || post.removedAt) return [];
    if (!(await canSee(ctx, await getAuthUserId(ctx), post))) return [];
    const rows = await ctx.db
      .query("postTags")
      .withIndex("by_post", (q) => q.eq("postId", postId))
      .take(MAX_POST_TAGS * 2);
    return rows.map((r) => r.tag);
  },
});

// ------------------------------------------------------------- follows

/** Follows a topic (`t:rust`) or a language (`l:go`): its new posts join your Following feed. */
export const follow = mutation({
  args: { tag: v.string() },
  returns: v.null(),
  handler: async (ctx, { tag }) => {
    const user = await requireWriter(ctx, "follow topics");
    if (parseTag(tag) === null) throw new ConvexError("That isn't a topic or language.");
    const existing = await ctx.db
      .query("tagFollows")
      .withIndex("by_pair", (q) => q.eq("userId", user._id).eq("tag", tag))
      .unique();
    if (existing) return null;
    const mine = await ctx.db
      .query("tagFollows")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .take(MAX_TAG_FOLLOWS);
    if (mine.length >= MAX_TAG_FOLLOWS) {
      throw new ConvexError(`You can follow up to ${MAX_TAG_FOLLOWS} topics and languages.`);
    }
    await enforceLimit(ctx, user, "follow");
    await ctx.db.insert("tagFollows", { userId: user._id, tag });
    return null;
  },
});

export const unfollow = mutation({
  args: { tag: v.string() },
  returns: v.null(),
  handler: async (ctx, { tag }) => {
    const user = await requireUser(ctx, "unfollow topics");
    const row = await ctx.db
      .query("tagFollows")
      .withIndex("by_pair", (q) => q.eq("userId", user._id).eq("tag", tag))
      .unique();
    if (row) await ctx.db.delete(row._id);
    return null;
  },
});

/** A tag's follower count and whether the viewer follows it, for its page. */
export const followStatus = query({
  args: { tag: v.string() },
  returns: v.object({ followerCount: v.number(), viewerFollows: v.boolean() }),
  handler: async (ctx, { tag }) => {
    const viewerId = await getAuthUserId(ctx);
    const stats = await ctx.db
      .query("tagStats")
      .withIndex("by_tag", (q) => q.eq("tag", tag))
      .unique();
    const mine =
      viewerId === null
        ? null
        : await ctx.db
            .query("tagFollows")
            .withIndex("by_pair", (q) => q.eq("userId", viewerId).eq("tag", tag))
            .unique();
    return { followerCount: stats?.followerCount ?? 0, viewerFollows: mine !== null };
  },
});

/** The topics and languages the viewer follows, newest first. Empty signed out. */
export const followed = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(v.string()),
  handler: async (ctx, { paginationOpts }) => {
    const viewerId = await getAuthUserId(ctx);
    if (viewerId === null) return { page: [], isDone: true, continueCursor: "" };
    const page = await ctx.db
      .query("tagFollows")
      .withIndex("by_user", (q) => q.eq("userId", viewerId))
      .order("desc")
      .paginate(paginationOpts);
    return { ...page, page: page.page.map((f) => f.tag) };
  },
});

// ------------------------------------------------------------- backfill

/** One page of top-level posts' repositories, as their first source names them. */
export const repoPage = internalQuery({
  args: { paginationOpts: paginationOptsValidator },
  returns: v.object({
    repos: v.array(v.object({ key: v.string(), owner: v.string(), repo: v.string() })),
    continueCursor: v.string(),
    isDone: v.boolean(),
  }),
  handler: async (ctx, { paginationOpts }) => {
    const res = await ctx.db
      .query("posts")
      .withIndex("by_top_level", (q) => q.lte("isReply", false))
      .paginate(paginationOpts);
    const repos = new Map<string, { key: string; owner: string; repo: string }>();
    for (const post of res.page) {
      const first = postSources(post)[0];
      if (post.repoKey && first && !repos.has(post.repoKey)) {
        repos.set(post.repoKey, { key: post.repoKey, owner: first.owner, repo: first.repo });
      }
    }
    return { repos: [...repos.values()], continueCursor: res.continueCursor, isDone: res.isDone };
  },
});

/** Re-tags one page of a repository's top-level posts from `repoTags`. */
export const tagRepoPage = internalMutation({
  args: { repoKey: v.string(), cursor: v.union(v.string(), v.null()) },
  returns: v.object({ continueCursor: v.string(), isDone: v.boolean() }),
  handler: async (ctx, { repoKey: key, cursor }) => {
    const res = await ctx.db
      .query("posts")
      .withIndex("by_repo_kind", (q) => q.eq("repoKey", key).lte("isReply", false))
      .paginate({ numItems: 100, cursor });
    for (const post of res.page) {
      await deletePostTags(ctx, post._id);
      await addPostTags(ctx, post._id, post);
    }
    return { continueCursor: res.continueCursor, isDone: res.isDone };
  },
});

/**
 * Tags posts written before tags existed. Run once by hand:
 * `npx convex run tags:backfill --prod`. Each repository's metadata is
 * fetched from GitHub once. Safe to run again.
 */
export const backfill = internalAction({
  args: {},
  returns: v.object({ repos: v.number() }),
  handler: async (ctx) => {
    const repos = new Map<string, { owner: string; repo: string }>();
    let cursor: string | null = null;
    for (;;) {
      const res: { repos: { key: string; owner: string; repo: string }[]; continueCursor: string; isDone: boolean } =
        await ctx.runQuery(internal.tags.repoPage, { paginationOpts: { numItems: 200, cursor } });
      for (const r of res.repos) if (!repos.has(r.key)) repos.set(r.key, r);
      if (res.isDone) break;
      cursor = res.continueCursor;
    }
    let tagged = 0;
    for (const [key, { owner, repo }] of repos) {
      const meta = await fetchRepoMeta(owner, repo);
      // A repository that is gone or now private keeps whatever tags its posts have.
      if (meta === null || meta.private || repoKey(meta.owner, meta.repo) !== key) continue;
      await ctx.runMutation(internal.tags.saveRepoTags, {
        repos: [{ repoKey: key, tags: repoTagsFrom(meta.topics, meta.language) }],
      });
      let page: string | null = null;
      for (;;) {
        const res: { continueCursor: string; isDone: boolean } = await ctx.runMutation(internal.tags.tagRepoPage, {
          repoKey: key,
          cursor: page,
        });
        if (res.isDone) break;
        page = res.continueCursor;
      }
      tagged++;
    }
    return { repos: tagged };
  },
});

// ------------------------------------------------------- top, repositories, people (F36)

/** At most this many recent top-level posts are scanned for the tag lists. */
const RANK_SCAN = 6000;
/** Posts per scan page: small, because a post can carry 24,000 characters of code. */
const RANK_PAGE = 200;
/** Tags written per mutation. */
const RANK_WRITE = 25;
/** How many of each list a tag page shows. */
const SHOW = { post: TAG_TOP_POSTS, repo: TAG_REPOS, person: TAG_PEOPLE };

const vRankCandidate = v.object({
  id: v.id("posts"),
  authorId: v.id("users"),
  createdAt: v.number(),
  reactions: v.number(),
  replies: v.number(),
  reposts: v.number(),
  quotes: v.number(),
  bookmarks: v.number(),
  repo: v.union(v.object({ key: v.string(), owner: v.string(), repo: v.string() }), v.null()),
  tags: v.array(v.string()),
});

/** One page of recent tagged top-level posts, without removed or held posts or suspended authors. */
export const rankScan = internalQuery({
  args: { since: v.number(), paginationOpts: paginationOptsValidator },
  returns: v.object({ items: v.array(vRankCandidate), continueCursor: v.string(), isDone: v.boolean() }),
  handler: async (ctx, { since, paginationOpts }) => {
    const res = await ctx.db
      .query("posts")
      .withIndex("by_top_level", (q) => q.eq("isReply", false).gte("_creationTime", since))
      .order("desc")
      .paginate(paginationOpts);
    const suspended = new Map<Id<"users">, boolean>();
    const items: TagCandidate<Id<"posts">, Id<"users">>[] = [];
    for (const post of res.page) {
      if (post.removedAt || post.heldAt) continue;
      const rows = await ctx.db
        .query("postTags")
        .withIndex("by_post", (q) => q.eq("postId", post._id))
        .take(MAX_POST_TAGS * 2);
      if (rows.length === 0) continue;
      if (!suspended.has(post.authorId)) {
        const author = await ctx.db.get(post.authorId);
        suspended.set(post.authorId, author === null || !!author.suspendedAt);
      }
      if (suspended.get(post.authorId)) continue;
      items.push({ ...candidate(post), authorId: post.authorId, tags: rows.map((r) => r.tag) });
    }
    return { items, continueCursor: res.continueCursor, isDone: res.isDone };
  },
});

/** The cron: ranks the last 30 days for the busiest tags and stores the lists. */
export const refreshRanks = internalAction({
  args: {},
  returns: v.object({ tags: v.number() }),
  handler: async (ctx) => {
    const now = Date.now();
    const items: TagCandidate<Id<"posts">, Id<"users">>[] = [];
    let cursor: string | null = null;
    for (let scanned = 0; scanned < RANK_SCAN; scanned += RANK_PAGE) {
      const res: { items: TagCandidate<Id<"posts">, Id<"users">>[]; continueCursor: string; isDone: boolean } =
        await ctx.runQuery(internal.tags.rankScan, {
          since: now - TAG_DAYS * 86_400_000,
          paginationOpts: { numItems: RANK_PAGE, cursor },
        });
      items.push(...res.items);
      if (res.isDone) break;
      cursor = res.continueCursor;
    }
    const ranks = tagRanks(items, now);
    for (let i = 0; i < ranks.length; i += RANK_WRITE) {
      await ctx.runMutation(internal.tags.writeRanks, {
        at: now,
        tags: ranks.slice(i, i + RANK_WRITE).map((r) => ({
          tag: r.tag,
          posts: r.posts.map((p) => ({ postId: p.id, score: p.score })),
          repos: r.repos,
          people: r.people,
        })),
      });
    }
    // Tags that dropped out of the window, or out of the busiest, lose their lists.
    while ((await ctx.runMutation(internal.tags.pruneRanks, { before: now })) > 0);
    return { tags: ranks.length };
  },
});

/** Replaces some tags' lists. */
export const writeRanks = internalMutation({
  args: {
    at: v.number(),
    tags: v.array(
      v.object({
        tag: v.string(),
        posts: v.array(v.object({ postId: v.id("posts"), score: v.number() })),
        repos: v.array(
          v.object({ key: v.string(), owner: v.string(), repo: v.string(), posts: v.number(), score: v.number() }),
        ),
        people: v.array(v.object({ userId: v.id("users"), posts: v.number(), score: v.number() })),
      }),
    ),
  },
  returns: v.null(),
  handler: async (ctx, { at, tags }) => {
    for (const t of tags) {
      const old = await ctx.db
        .query("tagRanks")
        .withIndex("by_tag_kind_rank", (q) => q.eq("tag", t.tag))
        .take(TAG_TOP_POSTS + TAG_REPOS + TAG_PEOPLE + 10);
      for (const row of old) await ctx.db.delete(row._id);
      const base = { tag: t.tag, at };
      for (const [rank, p] of t.posts.entries()) {
        await ctx.db.insert("tagRanks", { ...base, kind: "post", rank, score: p.score, postId: p.postId });
      }
      for (const [rank, r] of t.repos.entries()) {
        await ctx.db.insert("tagRanks", {
          ...base,
          kind: "repo",
          rank,
          score: r.score,
          repoKey: r.key,
          owner: r.owner,
          repo: r.repo,
          posts: r.posts,
        });
      }
      for (const [rank, p] of t.people.entries()) {
        await ctx.db.insert("tagRanks", {
          ...base,
          kind: "person",
          rank,
          score: p.score,
          userId: p.userId,
          posts: p.posts,
        });
      }
    }
    return null;
  },
});

/** Deletes up to 2,000 rows from refreshes before `before`; returns how many. */
export const pruneRanks = internalMutation({
  args: { before: v.number() },
  returns: v.number(),
  handler: async (ctx, { before }) => {
    const rows = await ctx.db
      .query("tagRanks")
      .withIndex("by_at", (q) => q.lt("at", before))
      .take(2000);
    for (const row of rows) await ctx.db.delete(row._id);
    return rows.length;
  },
});

async function rankRows(ctx: QueryCtx, tag: string, kind: Doc<"tagRanks">["kind"]) {
  return await ctx.db
    .query("tagRanks")
    .withIndex("by_tag_kind_rank", (q) => q.eq("tag", tag).eq("kind", kind))
    .take(SHOW[kind]);
}

/** A tag's top posts of the last 30 days, after the viewer's blocks and mutes. Refreshed hourly. */
export const top = query({
  args: { tag: v.string() },
  returns: v.array(vPostView),
  handler: async (ctx, { tag }) => {
    const viewerId = await getAuthUserId(ctx);
    const docs: Doc<"posts">[] = [];
    for (const row of await rankRows(ctx, tag, "post")) {
      const post = row.postId ? await ctx.db.get(row.postId) : null;
      if (post) docs.push(post);
    }
    return await toVisibleViews(ctx, viewerId, docs, { tombstones: false, feed: true });
  },
});

/** The repositories most discussed under a tag in the last 30 days, without ones the viewer muted. */
export const repos = query({
  args: { tag: v.string() },
  returns: v.array(v.object({ owner: v.string(), repo: v.string(), posts: v.number() })),
  handler: async (ctx, { tag }) => {
    const rules = new ViewerRules(ctx, await getAuthUserId(ctx));
    const out = [];
    for (const row of await rankRows(ctx, tag, "repo")) {
      if (!row.repoKey || !row.owner || !row.repo) continue;
      if (await rules.mutedRepo(row.repoKey)) continue;
      out.push({ owner: row.owner, repo: row.repo, posts: row.posts ?? 0 });
    }
    return out;
  },
});

/** Who posted most under a tag in the last 30 days, without suspended accounts or blocks either way. */
export const people = query({
  args: { tag: v.string() },
  returns: v.array(vPersonEntry),
  handler: async (ctx, { tag }) => {
    const rows = await rankRows(ctx, tag, "person");
    return await personEntries(
      ctx,
      rows.flatMap((r) => (r.userId ? [{ userId: r.userId, posts: r.posts ?? 0 }] : [])),
    );
  },
});
