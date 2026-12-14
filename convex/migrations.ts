import { Migrations } from "@convex-dev/migrations";
import { components, internal } from "./_generated/api";
import type { DataModel } from "./_generated/dataModel";
import { quietInternalMutation } from "./functions";
import { emptyReactionCounts, postSources } from "./model";
import { addCodeRefs } from "./codeRefs";
import { recountFile, recountPeople } from "./repoStats";
import { requestRoleCheck } from "./roleWrite";
import { postSearchText, userSearchText } from "../lib/source";

/**
 * Data migrations, run through `quietInternalMutation` so the triggers keep
 * counts exact while rows move, without notifying anyone. Every migration is safe to
 * run twice.
 *
 * Run them after a deploy that adds one (finished ones are skipped):
 *   npx convex run migrations:runAll          # local or dev
 *   npx convex run migrations:runAll --prod   # production
 * or run `migrations:runAll` from the Functions page of the dashboard.
 */
export const migrations = new Migrations<DataModel>(components.migrations, {
  internalMutation: quietInternalMutation,
});

export const run = migrations.runner();

/** v2 posts → v3: `source` becomes `sources`, and the v3 fields get defaults. */
export const postsToV3 = migrations.define({
  table: "posts",
  migrateOne: async (_ctx, post) => {
    const done =
      post.isReply !== undefined &&
      post.sources !== undefined &&
      post.source === undefined &&
      post.likeCount === undefined &&
      post.commentCount === undefined;
    if (done) return;
    return {
      isReply: post.isReply ?? false,
      replyToId: post.replyToId ?? null,
      rootId: post.rootId ?? null,
      quoteOfId: post.quoteOfId ?? null,
      sources: postSources(post),
      // Counts start from zero; the next two migrations add replies and
      // reactions through the triggers, which count them.
      reactionCounts: post.reactionCounts ?? emptyReactionCounts(),
      reactionTotal: post.reactionTotal ?? 0,
      replyCount: post.replyCount ?? 0,
      repostCount: post.repostCount ?? 0,
      quoteCount: post.quoteCount ?? 0,
      bookmarkCount: post.bookmarkCount ?? 0,
      removedAt: post.removedAt ?? null,
      removedReason: post.removedReason ?? null,
      source: undefined,
      likeCount: undefined,
      commentCount: undefined,
    };
  },
});

/** Each v2 comment becomes a reply post, keeping its original time. */
export const commentsToReplies = migrations.define({
  table: "comments",
  migrateOne: async (ctx, comment) => {
    const parent = await ctx.db.get(comment.postId);
    if (parent !== null) {
      await ctx.db.insert("posts", {
        authorId: comment.authorId,
        body: comment.body,
        repoKey: null,
        isReply: true,
        replyToId: parent._id,
        rootId: parent.rootId ?? parent._id,
        quoteOfId: null,
        sources: [],
        reactionCounts: emptyReactionCounts(),
        reactionTotal: 0,
        replyCount: 0,
        repostCount: 0,
        quoteCount: 0,
        bookmarkCount: 0,
        removedAt: null,
        removedReason: null,
        createdAt: comment._creationTime,
      });
    }
    await ctx.db.delete(comment._id);
  },
});

/** Each v2 like becomes a "like" reaction. */
export const likesToReactions = migrations.define({
  table: "likes",
  migrateOne: async (ctx, like) => {
    const post = await ctx.db.get(like.postId);
    const existing = await ctx.db
      .query("reactions")
      .withIndex("by_post_user", (q) => q.eq("postId", like.postId).eq("userId", like.userId))
      .unique();
    if (post !== null && existing === null) {
      await ctx.db.insert("reactions", { postId: like.postId, userId: like.userId, kind: "like" });
    }
    await ctx.db.delete(like._id);
  },
});

/** Gives v2 users an explicit role and a lowercased login. */
export const usersToV3 = migrations.define({
  table: "users",
  migrateOne: async (_ctx, user) => {
    const loginLower = user.login.toLowerCase();
    if (user.role !== undefined && user.suspendedAt !== undefined && user.loginLower === loginLower) return;
    return { role: user.role ?? "user", suspendedAt: user.suspendedAt ?? null, loginLower };
  },
});

/** Phase 3: post search text for posts written before search. */
export const postsSearchText = migrations.define({
  table: "posts",
  migrateOne: async (_ctx, post) => {
    if (post.searchText !== undefined) return;
    return { searchText: postSearchText(post.body, postSources(post)) };
  },
});

/** Phase 3: people search text for accounts that haven't signed in since. */
export const usersSearchText = migrations.define({
  table: "users",
  migrateOne: async (_ctx, user) => {
    if (user.searchText !== undefined) return;
    return { searchText: userSearchText(user.login, user.name) };
  },
});

/** Phase 3: where existing posts quote code, for the reader's discussion markers. */
export const codeRefsBackfill = migrations.define({
  table: "posts",
  migrateOne: async (ctx, post) => {
    const existing = await ctx.db
      .query("codeRefs")
      .withIndex("by_post", (q) => q.eq("postId", post._id))
      .first();
    if (existing === null) await addCodeRefs(ctx, post._id, post);
  },
});

/**
 * Phase 3b.4: the repository hub's file counts, recounted from `codeRefs`
 * once per file (at the file's first ref), so running it again only
 * corrects drift.
 */
export const fileStats = migrations.define({
  table: "codeRefs",
  batchSize: 20,
  migrateOne: async (ctx, ref) => {
    const first = await ctx.db
      .query("codeRefs")
      .withIndex("by_file", (q) => q.eq("repoKey", ref.repoKey).eq("path", ref.path))
      .first();
    if (first?._id === ref._id) await recountFile(ctx, ref.repoKey, ref.path);
  },
});

/** Phase 3b.4: who posts about each repository, recounted once per repository (at its first post). */
export const repoPeople = migrations.define({
  table: "posts",
  batchSize: 20,
  migrateOne: async (ctx, post) => {
    if (!post.repoKey) return;
    const key = post.repoKey;
    const first = await ctx.db
      .query("posts")
      .withIndex("by_repo_kind", (q) => q.eq("repoKey", key))
      .first();
    if (first?._id === post._id) await recountPeople(ctx, key);
  },
});

/**
 * F47: a maintainer-badge check for everyone who has posted about a
 * repository. Each pair is asked once (`requestRoleCheck` skips fresh rows),
 * spread over half an hour so GitHub is not asked all at once.
 */
export const repoRolesBackfill = migrations.define({
  table: "posts",
  batchSize: 50,
  migrateOne: async (ctx, post) => {
    if (!post.repoKey || post.removedAt) return;
    await requestRoleCheck(ctx, post.repoKey, post.authorId, Math.floor(Math.random() * 30 * 60 * 1000));
  },
});

export const runAll = migrations.runner([
  internal.migrations.postsToV3,
  internal.migrations.commentsToReplies,
  internal.migrations.likesToReactions,
  internal.migrations.usersToV3,
  internal.migrations.postsSearchText,
  internal.migrations.usersSearchText,
  internal.migrations.codeRefsBackfill,
  internal.migrations.fileStats,
  internal.migrations.repoPeople,
  internal.migrations.repoRolesBackfill,
]);
