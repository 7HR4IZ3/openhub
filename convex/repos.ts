import { getAuthUserId } from "@convex-dev/auth/server";
import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import { action, internalQuery, query } from "./_generated/server";
import { internalMutation, mutation } from "./functions";
import { fetchRepoMeta } from "./github";
import { userToken } from "./githubTokens";
import { requireUser, requireWriterById } from "./guards";
import { enforceLimit } from "./limits";
import { DISCUSSED_CAP, isValidRepoPart, repoKey } from "../lib/source";

/** Whether the repository is already known to be public (it has a stats row). */
export const knownRepo = internalQuery({
  args: { repoKey: v.string() },
  returns: v.boolean(),
  handler: async (ctx, { repoKey }) =>
    (await ctx.db
      .query("repoStats")
      .withIndex("by_repo", (q) => q.eq("repoKey", repoKey))
      .unique()) !== null,
});

/**
 * Follows a repository. The first follow checks with GitHub that it is
 * public and records it in `repoStats`; later follows trust that row.
 */
export const follow = action({
  args: { owner: v.string(), repo: v.string() },
  returns: v.null(),
  handler: async (ctx, { owner, repo }): Promise<null> => {
    const userId = await ctx.runQuery(internal.users.currentUserId, {});
    if (userId === null) throw new ConvexError("Sign in to follow repositories.");
    if (!isValidRepoPart(owner) || !isValidRepoPart(repo)) throw new ConvexError("Invalid repository.");
    const key = repoKey(owner, repo);
    let names = { owner, repo };
    if (!(await ctx.runQuery(internal.repos.knownRepo, { repoKey: key }))) {
      const meta = await fetchRepoMeta(owner, repo, await userToken(ctx, userId));
      if (meta === null || meta.private) {
        throw new ConvexError("Only public repositories can be followed. If this one is public, try again shortly.");
      }
      names = { owner: meta.owner, repo: meta.repo };
    }
    await ctx.runMutation(internal.repos.insertFollow, { userId, repoKey: key, ...names });
    return null;
  },
});

export const insertFollow = internalMutation({
  args: { userId: v.id("users"), repoKey: v.string(), owner: v.string(), repo: v.string() },
  returns: v.null(),
  handler: async (ctx, { userId, repoKey, owner, repo }) => {
    const user = await requireWriterById(ctx, userId);
    const existing = await ctx.db
      .query("repoFollows")
      .withIndex("by_pair", (q) => q.eq("userId", userId).eq("repoKey", repoKey))
      .unique();
    if (existing) return null;
    await enforceLimit(ctx, user, "follow");
    const stats = await ctx.db
      .query("repoStats")
      .withIndex("by_repo", (q) => q.eq("repoKey", repoKey))
      .unique();
    // Created at 0: the repoFollows trigger counts the follow below.
    if (stats === null) await ctx.db.insert("repoStats", { repoKey, owner, repo, followerCount: 0 });
    await ctx.db.insert("repoFollows", { userId, repoKey });
    return null;
  },
});

export const unfollow = mutation({
  args: { owner: v.string(), repo: v.string() },
  returns: v.null(),
  handler: async (ctx, { owner, repo }) => {
    const user = await requireUser(ctx, "unfollow repositories");
    const row = await ctx.db
      .query("repoFollows")
      .withIndex("by_pair", (q) => q.eq("userId", user._id).eq("repoKey", repoKey(owner, repo)))
      .unique();
    if (row) await ctx.db.delete(row._id);
    return null;
  },
});

/** Follower count and whether the viewer follows, for the repository header. */
export const status = query({
  args: { owner: v.string(), repo: v.string() },
  returns: v.object({ followerCount: v.number(), viewerFollows: v.boolean() }),
  handler: async (ctx, { owner, repo }) => {
    const key = repoKey(owner, repo);
    const viewerId = await getAuthUserId(ctx);
    const stats = await ctx.db
      .query("repoStats")
      .withIndex("by_repo", (q) => q.eq("repoKey", key))
      .unique();
    const mine =
      viewerId === null
        ? null
        : await ctx.db
            .query("repoFollows")
            .withIndex("by_pair", (q) => q.eq("userId", viewerId).eq("repoKey", key))
            .unique();
    return { followerCount: stats?.followerCount ?? 0, viewerFollows: mine !== null };
  },
});

/** Repositories a person follows, most recent first. */
export const followedBy = query({
  args: { userId: v.id("users"), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(
    v.object({ owner: v.string(), repo: v.string(), followerCount: v.number(), viewerFollows: v.boolean() }),
  ),
  handler: async (ctx, { userId, paginationOpts }) => {
    const viewerId = await getAuthUserId(ctx);
    const page = await ctx.db
      .query("repoFollows")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .order("desc")
      .paginate(paginationOpts);
    const rows = [];
    for (const f of page.page) {
      const stats = await ctx.db
        .query("repoStats")
        .withIndex("by_repo", (q) => q.eq("repoKey", f.repoKey))
        .unique();
      if (stats === null) continue;
      const viewerFollows =
        viewerId === userId ||
        (viewerId !== null &&
          (await ctx.db
            .query("repoFollows")
            .withIndex("by_pair", (q) => q.eq("userId", viewerId).eq("repoKey", f.repoKey))
            .unique()) !== null);
      rows.push({ owner: stats.owner, repo: stats.repo, followerCount: stats.followerCount, viewerFollows });
    }
    return { ...page, page: rows };
  },
});

/**
 * For a page of search results (at most 20 `owner/repo` keys): how many
 * visible top-level posts each has, counted up to 100. Public counts, the
 * same for everyone; repositories without posts are left out.
 */
export const discussed = query({
  args: { repoKeys: v.array(v.string()) },
  returns: v.array(v.object({ repoKey: v.string(), posts: v.number() })),
  handler: async (ctx, { repoKeys }) => {
    const out = [];
    for (const key of [...new Set(repoKeys)].slice(0, 20)) {
      const posts = await ctx.db
        .query("posts")
        .withIndex("by_repo_kind", (q) => q.eq("repoKey", key).lte("isReply", false))
        .take(DISCUSSED_CAP);
      const visible = posts.filter((p) => !p.removedAt && !p.heldAt).length;
      if (visible > 0) out.push({ repoKey: key, posts: visible });
    }
    return out;
  },
});
