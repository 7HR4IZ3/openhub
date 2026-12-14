import { getAuthUserId } from "@convex-dev/auth/server";
import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { internalMutation, mutation } from "./functions";
import { requireUser } from "./guards";
import { toPublicUser, vPublicUser } from "./model";
import { changeUnread, SYSTEM_KINDS } from "./notify";
import { vCheckStatus, vNotificationKind } from "./schema";
import { canSeeCollection, ViewerRules } from "./visibility";

const vNotificationView = v.object({
  _id: v.id("notifications"),
  kind: vNotificationKind,
  actors: v.array(vPublicUser),
  count: v.number(),
  latestAt: v.number(),
  read: v.boolean(),
  /** The post it is about, with the start of its text. Null for follows. */
  post: v.union(v.object({ _id: v.id("posts"), excerpt: v.string() }), v.null()),
  /** The saved snippet a code alert is about, and what its check found. */
  snippet: v.union(
    v.object({
      _id: v.id("snippets"),
      owner: v.string(),
      repo: v.string(),
      path: v.string(),
      startLine: v.number(),
      endLine: v.number(),
      status: vCheckStatus,
    }),
    v.null(),
  ),
  /** The followed repository a watch alert is about; `count` is its new posts that day. */
  repo: v.union(v.object({ owner: v.string(), repo: v.string() }), v.null()),
  /** The week a digest covers, like `2026-W50`. */
  week: v.union(v.string(), v.null()),
  /** The public collection or tour a mention is in (F54). */
  collection: v.union(
    v.object({ title: v.string(), ownerLogin: v.string(), slug: v.string(), isTour: v.boolean() }),
    v.null(),
  ),
  /** For one person joining (F55): whether the viewer follows them here yet. Null otherwise. */
  viewerFollows: v.union(v.boolean(), v.null()),
});

const EXCERPT = 140;

/**
 * A group as the viewer sees it now: without actors who are suspended,
 * blocked either way or muted, and dropped when none are left or its post
 * is gone, hidden from the viewer, or muted.
 */
async function toView(ctx: QueryCtx, rules: ViewerRules, n: Doc<"notifications">) {
  if (SYSTEM_KINDS.includes(n.kind)) return await systemView(ctx, n);
  const actors = [];
  let dropped = 0;
  for (const id of n.actorIds) {
    const user = await rules.user(id);
    // Someone who has since asked not to be found through GitHub no longer shows as joining.
    const hidden = n.kind === "joined" && user?.githubFindable === false;
    if (user && !user.suspendedAt && !hidden && !(await rules.blocked(id)) && !(await rules.mutedUser(id))) {
      actors.push(toPublicUser(user));
    } else {
      dropped += 1;
    }
  }
  if (actors.length === 0) return null;
  let post = null;
  if (n.postId) {
    const doc = await ctx.db.get(n.postId);
    // A notification about a post that is gone has nothing left to show.
    if (doc === null || doc.removedAt || !(await rules.canSee(doc)) || (await rules.muted(doc))) return null;
    const text = doc.body.replace(/\s+/g, " ").trim();
    post = { _id: doc._id, excerpt: text.length > EXCERPT ? `${text.slice(0, EXCERPT - 1)}…` : text };
  }
  let collection = null;
  if (n.collectionId) {
    const doc = await ctx.db.get(n.collectionId);
    // Gone, private again, held or removed: nothing left to show.
    if (doc === null || !(await canSeeCollection(ctx, n.userId, doc)) || !doc.listed) return null;
    const owner = await rules.user(doc.ownerId);
    if (owner === null) return null;
    collection = { title: doc.title, ownerLogin: owner.login, slug: doc.slug, isTour: !!doc.isTour };
  }
  return {
    _id: n._id,
    kind: n.kind,
    actors,
    count: Math.max(actors.length, n.count - dropped),
    latestAt: n.latestAt,
    read: n.readAt !== null,
    post,
    snippet: null,
    repo: null,
    week: null,
    collection,
    viewerFollows: n.kind === "joined" && actors.length === 1 ? await follows(ctx, n.userId, actors[0]!._id) : null,
  };
}

async function follows(ctx: QueryCtx, followerId: Id<"users">, followeeId: Id<"users">): Promise<boolean> {
  const row = await ctx.db
    .query("follows")
    .withIndex("by_pair", (q) => q.eq("followerId", followerId).eq("followeeId", followeeId))
    .unique();
  return row !== null;
}

/** An alert from OpenHub: dropped when what it is about is gone. */
async function systemView(ctx: QueryCtx, n: Doc<"notifications">) {
  const base = {
    _id: n._id,
    kind: n.kind,
    actors: [],
    count: n.count,
    latestAt: n.latestAt,
    read: n.readAt !== null,
    post: null,
    snippet: null,
    repo: null,
    week: null,
    collection: null,
    viewerFollows: null,
  };
  if (n.kind === "watch" && n.repoKey) {
    const key = n.repoKey;
    const stats = await ctx.db
      .query("repoStats")
      .withIndex("by_repo", (q) => q.eq("repoKey", key))
      .unique();
    const [owner, repo] = key.replace(/^github:/, "").split("/");
    return { ...base, repo: { owner: stats?.owner ?? owner!, repo: stats?.repo ?? repo! } };
  }
  if (n.kind === "digest" && n.week) return { ...base, week: n.week };
  if (n.kind === "code_changed") {
    const snippet = n.snippetId ? await ctx.db.get(n.snippetId) : null;
    if (snippet === null || snippet.ownerId !== n.userId) return null;
    const check = await ctx.db
      .query("snippetChecks")
      .withIndex("by_snippet", (q) => q.eq("snippetId", snippet._id))
      .unique();
    if (check === null || check.status === "same") return null;
    const s = snippet.source;
    return {
      ...base,
      snippet: {
        _id: snippet._id,
        owner: s.owner,
        repo: s.repo,
        path: s.path,
        startLine: s.startLine,
        endLine: s.endLine,
        status: check.status,
      },
    };
  }
  return null;
}

/** The viewer's notification groups, newest first. `mentions` shows only mentions. */
export const list = query({
  args: { mentions: v.boolean(), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(vNotificationView),
  handler: async (ctx, { mentions, paginationOpts }) => {
    const user = await requireUser(ctx, "see notifications");
    const base = ctx.db.query("notifications");
    const indexed = mentions
      ? base.withIndex("by_user_kind", (q) => q.eq("userId", user._id).eq("kind", "mention"))
      : base.withIndex("by_user_latest", (q) => q.eq("userId", user._id));
    const page = await indexed.order("desc").paginate(paginationOpts);
    const rules = new ViewerRules(ctx, user._id);
    const views = [];
    for (const n of page.page) {
      const view = await toView(ctx, rules, n);
      if (view) views.push(view);
    }
    return { ...page, page: views };
  },
});

/** How many groups are unread, for the badge. 0 when signed out. */
export const unreadCount = query({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) return 0;
    const inbox = await ctx.db
      .query("inboxes")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .unique();
    return inbox?.unread ?? 0;
  },
});

const READ_BATCH = 200;

/**
 * Marks everything read. Unread groups are always the newest (a group becomes
 * unread only when it is bumped to the top), so this walks from the top and
 * stops at the first read one.
 */
export const markAllRead = mutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const user = await requireUser(ctx, "see notifications");
    await changeUnread(ctx, user._id, "reset");
    await markRead(ctx, user._id);
    return null;
  },
});

export const markReadBatch = internalMutation({
  args: { userId: v.id("users") },
  returns: v.null(),
  handler: async (ctx, { userId }) => {
    await markRead(ctx, userId);
    return null;
  },
});

async function markRead(ctx: MutationCtx, userId: Id<"users">) {
  const now = Date.now();
  const rows = await ctx.db
    .query("notifications")
    .withIndex("by_user_latest", (q) => q.eq("userId", userId))
    .order("desc")
    .take(READ_BATCH);
  for (const row of rows) {
    if (row.readAt !== null) return;
    await ctx.db.patch(row._id, { readAt: now });
  }
  if (rows.length === READ_BATCH) {
    await ctx.scheduler.runAfter(0, internal.notifications.markReadBatch, { userId });
  }
}
