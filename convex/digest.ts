import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { query, type QueryCtx } from "./_generated/server";
import { internalMutation } from "./functions";
import { requireUser } from "./guards";
import { vPostView, type PostView } from "./model";
import { alertOff, notifySystem } from "./notify";
import { engagement } from "./ranking";
import { candidate } from "./trending";
import { toVisibleViews, ViewerRules } from "./visibility";
import { DIGEST_MAX_REPOS, DIGEST_MAX_TAGS, DIGEST_SCAN, DIGEST_TOP, previousWeek, weekRange } from "../lib/digest";

/*
 * The weekly digest (F50). On Monday a cron walks every person, a few at a
 * time, and sends "Your week" to those whose followed repositories or
 * topics had new posts. The page (`/digest/<week>`) is read live, with the
 * reader's own rules, so it never shows what they can't or don't want to see.
 */

/** People checked per batch: each costs up to 60 index reads. */
const BATCH = 25;

type Range = { start: number; end: number };

/** Top-level posts about a repository in the week, newest first. */
async function repoPosts(ctx: QueryCtx, repoKey: string, range: Range, limit: number) {
  return await ctx.db
    .query("posts")
    .withIndex("by_repo_kind", (q) =>
      q.eq("repoKey", repoKey).eq("isReply", false).gte("_creationTime", range.start).lt("_creationTime", range.end),
    )
    .order("desc")
    .take(limit);
}

/** Top-level posts tagged `tag` in the week, newest first. */
async function tagPosts(ctx: QueryCtx, tag: string, range: Range, limit: number) {
  const rows = await ctx.db
    .query("postTags")
    .withIndex("by_tag", (q) => q.eq("tag", tag).gte("at", range.start).lt("at", range.end))
    .order("desc")
    .take(limit);
  const posts: Doc<"posts">[] = [];
  for (const row of rows) {
    const post = await ctx.db.get(row.postId);
    if (post && !post.isReply && !post.removedAt) posts.push(post);
  }
  return posts;
}

async function followsOf(ctx: QueryCtx, userId: Id<"users">) {
  const [repos, tags] = await Promise.all([
    ctx.db
      .query("repoFollows")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .take(DIGEST_MAX_REPOS),
    ctx.db
      .query("tagFollows")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .take(DIGEST_MAX_TAGS),
  ]);
  return { repos: repos.map((r) => r.repoKey), tags: tags.map((t) => t.tag) };
}

/** Whether anything the person follows had a post by someone else that week. */
async function hasNews(ctx: QueryCtx, userId: Id<"users">, range: Range): Promise<boolean> {
  const { repos, tags } = await followsOf(ctx, userId);
  for (const key of repos) {
    if ((await repoPosts(ctx, key, range, 5)).some((p) => p.authorId !== userId && !p.heldAt && !p.removedAt)) {
      return true;
    }
  }
  for (const tag of tags) {
    if ((await tagPosts(ctx, tag, range, 5)).some((p) => p.authorId !== userId && !p.heldAt)) return true;
  }
  return false;
}

/** Monday's cron: starts the digest for last week. */
export const start = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    await ctx.scheduler.runAfter(0, internal.digest.sendBatch, { week: previousWeek(Date.now()), cursor: null });
    return null;
  },
});

/** Sends one week's digest to a batch of people, then schedules the next batch. */
export const sendBatch = internalMutation({
  args: { week: v.string(), cursor: v.union(v.string(), v.null()) },
  returns: v.number(),
  handler: async (ctx, { week, cursor }) => {
    const range = weekRange(week);
    if (!range) return 0;
    const page = await ctx.db.query("users").paginate({ numItems: BATCH, cursor });
    let sent = 0;
    for (const user of page.page) {
      if (user.suspendedAt || (await alertOff(ctx, user._id, "digest"))) continue;
      if (!(await hasNews(ctx, user._id, range))) continue;
      // One a week: sending the same week again only brings it back to the top.
      if (await notifySystem(ctx, { userId: user._id, kind: "digest", groupKey: `digest:${week}`, week })) sent += 1;
    }
    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, internal.digest.sendBatch, { week, cursor: page.continueCursor });
    }
    return sent;
  },
});

// ---------------------------------------------------------------- the page

const vSection = v.object({
  /** `github:owner/repo` for a repository, or a tag (`t:rust`, `l:go`). */
  key: v.string(),
  /** The repository's owner and name, for a repository section. */
  repo: v.union(v.object({ owner: v.string(), repo: v.string() }), v.null()),
  /** Posts that week (counted up to the scan limit). */
  count: v.number(),
  posts: v.array(vPostView),
});
type Section = { key: string; repo: { owner: string; repo: string } | null; count: number; posts: PostView[] };

/** Ranks a list's posts by engagement and returns the top ones the viewer may see. */
async function topViews(
  ctx: QueryCtx,
  viewerId: Id<"users">,
  rules: ViewerRules,
  posts: Doc<"posts">[],
  shown: Set<string>,
): Promise<{ count: number; views: PostView[] }> {
  const fresh = posts.filter((p) => !shown.has(p._id));
  const ranked = [...fresh].sort((a, b) => engagement(candidate(b)) - engagement(candidate(a)));
  const views = (await toVisibleViews(ctx, viewerId, ranked, { tombstones: false, feed: true }, rules)).slice(
    0,
    DIGEST_TOP,
  );
  for (const view of views) shown.add(view._id);
  return { count: posts.length, views };
}

/**
 * A week of what the viewer follows: the top posts for each followed
 * repository, then each followed topic or language, busiest first. Posts
 * shown under a repository aren't repeated under a topic. Null when `week`
 * isn't a week.
 */
export const get = query({
  args: { week: v.string() },
  returns: v.union(
    v.object({
      week: v.string(),
      start: v.number(),
      end: v.number(),
      repos: v.array(vSection),
      tags: v.array(vSection),
    }),
    v.null(),
  ),
  handler: async (ctx, { week }) => {
    const user = await requireUser(ctx, "see your digest");
    const range = weekRange(week);
    if (!range) return null;
    if (range.start > Date.now()) throw new ConvexError("That week hasn't happened yet.");
    const rules = new ViewerRules(ctx, user._id);
    const { repos, tags } = await followsOf(ctx, user._id);
    const shown = new Set<string>();

    const repoSections: Section[] = [];
    for (const key of repos) {
      const posts = await repoPosts(ctx, key, range, DIGEST_SCAN);
      if (posts.length === 0) continue;
      const { count, views } = await topViews(ctx, user._id, rules, posts, shown);
      if (views.length === 0) continue;
      const stats = await ctx.db
        .query("repoStats")
        .withIndex("by_repo", (q) => q.eq("repoKey", key))
        .unique();
      const [owner, name] = key.replace(/^github:/, "").split("/");
      repoSections.push({
        key,
        repo: { owner: stats?.owner ?? owner!, repo: stats?.repo ?? name! },
        count,
        posts: views,
      });
    }

    const tagSections: Section[] = [];
    for (const tag of tags) {
      const posts = await tagPosts(ctx, tag, range, DIGEST_SCAN);
      if (posts.length === 0) continue;
      const { count, views } = await topViews(ctx, user._id, rules, posts, shown);
      if (views.length > 0) tagSections.push({ key: tag, repo: null, count, posts: views });
    }

    const busiest = (a: Section, b: Section) => b.count - a.count;
    return { week, ...range, repos: repoSections.sort(busiest), tags: tagSections.sort(busiest) };
  },
});
