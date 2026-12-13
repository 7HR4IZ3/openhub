import { getAuthUserId } from "@convex-dev/auth/server";
import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { internalMutation, mutation } from "./functions";
import { requireUser } from "./guards";
import { toPublicUser, vPublicUser } from "./model";
import { changeUnread } from "./notify";
import { vNotificationKind } from "./schema";

const vNotificationView = v.object({
  _id: v.id("notifications"),
  kind: vNotificationKind,
  actors: v.array(vPublicUser),
  count: v.number(),
  latestAt: v.number(),
  read: v.boolean(),
  /** The post it is about, with the start of its text. Null for follows. */
  post: v.union(v.object({ _id: v.id("posts"), excerpt: v.string() }), v.null()),
});

const EXCERPT = 140;

async function toView(ctx: QueryCtx, n: Doc<"notifications">) {
  const actors = [];
  for (const id of n.actorIds) {
    const user = await ctx.db.get(id);
    if (user && !user.suspendedAt) actors.push(toPublicUser(user));
  }
  let post = null;
  if (n.postId) {
    const doc = await ctx.db.get(n.postId);
    // A notification about a post that is gone has nothing left to show.
    if (doc === null || doc.removedAt) return null;
    const text = doc.body.replace(/\s+/g, " ").trim();
    post = { _id: doc._id, excerpt: text.length > EXCERPT ? `${text.slice(0, EXCERPT - 1)}…` : text };
  }
  if (actors.length === 0) return null;
  return {
    _id: n._id,
    kind: n.kind,
    actors,
    count: n.count,
    latestAt: n.latestAt,
    read: n.readAt !== null,
    post,
  };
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
    const views = [];
    for (const n of page.page) {
      const view = await toView(ctx, n);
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
