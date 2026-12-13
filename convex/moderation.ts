import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import { ConvexError, v, type Infer } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { mutation } from "./functions";
import { hasRole, requireRole, roleOf } from "./guards";
import { postSources, toPublicUser, vPublicUser } from "./model";
import { MAX_REPORT_NOTE_CHARS } from "./reports";
import { isListed } from "./visibility";
import {
  vModAction,
  vModTarget,
  vPostSource,
  vRemovedReason,
  vReportReason,
  vRole,
  type ModAction,
  type ModTarget,
  type ReportReason,
} from "./schema";

/**
 * The moderation queue and its actions, for moderators and admins only
 * (`requireRole`). Every action is written to `modActions`.
 */

const vQueuePost = v.object({
  body: v.string(),
  sources: v.array(vPostSource),
  createdAt: v.number(),
  author: v.union(vPublicUser, v.null()),
  authorSuspended: v.boolean(),
  removed: v.union(vRemovedReason, v.null()),
  held: v.boolean(),
  isReply: v.boolean(),
});

const vQueueUser = v.object({
  user: vPublicUser,
  role: vRole,
  suspended: v.boolean(),
});

const vQueueCollection = v.object({
  title: v.string(),
  slug: v.string(),
  description: v.union(v.string(), v.null()),
  visibility: v.union(v.literal("private"), v.literal("public")),
  itemCount: v.number(),
  owner: v.union(vPublicUser, v.null()),
  ownerSuspended: v.boolean(),
  removed: v.boolean(),
  held: v.boolean(),
});

const vQueueItem = v.object({
  /** The lead report: the group's key. */
  _id: v.id("reports"),
  target: vModTarget,
  /** Null when the post or account no longer exists. */
  post: v.union(vQueuePost, v.null()),
  user: v.union(vQueueUser, v.null()),
  collection: v.union(vQueueCollection, v.null()),
  firstAt: v.number(),
  count: v.number(),
  reasons: v.array(v.object({ reason: vReportReason, count: v.number() })),
  notes: v.array(
    v.object({
      /** Null for a post held automatically. */
      reporter: v.union(v.string(), v.null()),
      reason: vReportReason,
      note: v.string(),
      at: v.number(),
    }),
  ),
});
export type QueueItem = Infer<typeof vQueueItem>;

/** Open reports of one target, at most this many read for a group. */
const GROUP_LIMIT = 100;

type TargetId = ModTarget["id"];

async function openReports(ctx: QueryCtx, targetId: TargetId) {
  return await ctx.db
    .query("reports")
    .withIndex("by_target", (q) => q.eq("target.id", targetId).eq("status", "open"))
    .take(GROUP_LIMIT);
}

async function queuePost(ctx: QueryCtx, id: Id<"posts">): Promise<Infer<typeof vQueuePost> | null> {
  const post = await ctx.db.get(id);
  if (post === null) return null;
  const author = await ctx.db.get(post.authorId);
  return {
    body: post.body,
    sources: postSources(post),
    createdAt: post.createdAt ?? post._creationTime,
    author: author ? toPublicUser(author) : null,
    authorSuspended: !!author?.suspendedAt,
    removed: post.removedAt ? (post.removedReason ?? "author") : null,
    held: !!post.heldAt,
    isReply: post.isReply ?? false,
  };
}

async function queueCollection(
  ctx: QueryCtx,
  id: Id<"collections">,
): Promise<Infer<typeof vQueueCollection> | null> {
  const c = await ctx.db.get(id);
  if (c === null) return null;
  const owner = await ctx.db.get(c.ownerId);
  return {
    title: c.title,
    slug: c.slug,
    description: c.description,
    visibility: c.visibility,
    itemCount: c.itemCount,
    owner: owner ? toPublicUser(owner) : null,
    ownerSuspended: !!owner?.suspendedAt,
    removed: !!c.removedAt,
    held: !!c.heldAt,
  };
}

async function queueUser(ctx: QueryCtx, id: Id<"users">): Promise<Infer<typeof vQueueUser> | null> {
  const user = await ctx.db.get(id);
  return user ? { user: toPublicUser(user), role: roleOf(user), suspended: !!user.suspendedAt } : null;
}

/** Open reports grouped by what they report, oldest group first. */
export const queue = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(vQueueItem),
  handler: async (ctx, { paginationOpts }) => {
    await requireRole(ctx, "moderator");
    const page = await ctx.db
      .query("reports")
      .withIndex("by_status", (q) => q.eq("status", "open").eq("lead", true))
      .order("asc")
      .paginate(paginationOpts);
    const items: QueueItem[] = [];
    for (const lead of page.page) {
      const reports = await openReports(ctx, lead.target.id);
      const tally = new Map<ReportReason, number>();
      const notes = [];
      for (const r of reports) {
        tally.set(r.reason, (tally.get(r.reason) ?? 0) + 1);
        if (r.note) {
          const reporter = r.reporterId ? await ctx.db.get(r.reporterId) : null;
          notes.push({ reporter: reporter?.login ?? null, reason: r.reason, note: r.note, at: r._creationTime });
        }
      }
      items.push({
        _id: lead._id,
        target: lead.target,
        post: lead.target.kind === "post" ? await queuePost(ctx, lead.target.id) : null,
        user: lead.target.kind === "user" ? await queueUser(ctx, lead.target.id) : null,
        collection: lead.target.kind === "collection" ? await queueCollection(ctx, lead.target.id) : null,
        firstAt: lead._creationTime,
        count: reports.length,
        reasons: [...tally].map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count),
        notes: notes.slice(-10),
      });
    }
    return { ...page, page: items };
  },
});

const vLogEntry = v.object({
  _id: v.id("modActions"),
  at: v.number(),
  action: vModAction,
  note: v.union(v.string(), v.null()),
  moderator: v.union(v.string(), v.null()),
  target: vModTarget,
  /** A post's first words, an account's login, or a collection's title. */
  label: v.string(),
  /** Where a collection lives, to link to it. */
  href: v.union(v.string(), v.null()),
  /** What would reverse this action now, if it is still in effect. */
  undo: v.union(v.literal("restore"), v.literal("unsuspend"), v.null()),
});

const LABEL_CHARS = 100;

/** Every moderation action, newest first. */
export const log = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(vLogEntry),
  handler: async (ctx, { paginationOpts }) => {
    await requireRole(ctx, "moderator");
    const page = await ctx.db
      .query("modActions")
      .withIndex("by_creation_time")
      .order("desc")
      .paginate(paginationOpts);
    const entries = [];
    for (const a of page.page) {
      const moderator = await ctx.db.get(a.moderatorId);
      let label = "";
      let undo: "restore" | "unsuspend" | null = null;
      let href: string | null = null;
      if (a.target.kind === "post") {
        const post = await ctx.db.get(a.target.id);
        const text = post?.body.replace(/\s+/g, " ").trim() ?? "";
        label = post === null ? "Deleted post" : text.length > LABEL_CHARS ? `${text.slice(0, LABEL_CHARS - 1)}…` : text;
        if (a.action === "remove" && post?.removedReason === "moderator") undo = "restore";
      } else if (a.target.kind === "collection") {
        const c = await ctx.db.get(a.target.id);
        const owner = c ? await ctx.db.get(c.ownerId) : null;
        label = c ? c.title : "Deleted collection";
        if (c && owner) href = `/u/${owner.login}/c/${c.slug}`;
        if (a.action === "remove" && c?.removedAt) undo = "restore";
      } else {
        const user = await ctx.db.get(a.target.id);
        label = user ? `@${user.login}` : "Deleted account";
        if (a.action === "suspend" && user?.suspendedAt) undo = "unsuspend";
      }
      entries.push({
        _id: a._id,
        at: a._creationTime,
        action: a.action,
        note: a.note,
        moderator: moderator?.login ?? null,
        target: a.target,
        label,
        href,
        undo,
      });
    }
    return { ...page, page: entries };
  },
});

/** Closes every open report on a target. */
async function resolveReports(
  ctx: MutationCtx,
  targetId: TargetId,
  resolution: Doc<"reports">["resolution"],
  moderatorId: Id<"users">,
) {
  for (;;) {
    const open = await openReports(ctx, targetId);
    for (const r of open) {
      await ctx.db.patch(r._id, {
        status: "resolved",
        lead: false,
        resolution,
        resolvedBy: moderatorId,
        resolvedAt: Date.now(),
      });
    }
    if (open.length < GROUP_LIMIT) return;
  }
}

async function suspendable(ctx: MutationCtx, moderator: Doc<"users">, userId: Id<"users">) {
  const user = await ctx.db.get(userId);
  if (user === null) throw new ConvexError("That account doesn't exist.");
  if (user._id === moderator._id) throw new ConvexError("You can't suspend yourself.");
  if (hasRole(user, roleOf(moderator))) throw new ConvexError("Only an admin can suspend a moderator, and nobody can suspend an admin.");
  return user;
}

async function loadCollection(ctx: MutationCtx, target: ModTarget) {
  if (target.kind !== "collection") return null;
  const c = await ctx.db.get(target.id);
  if (c === null) throw new ConvexError("That collection no longer exists.");
  return c;
}

async function loadPost(ctx: MutationCtx, target: ModTarget) {
  if (target.kind !== "post") throw new ConvexError("That action applies to posts.");
  const post = await ctx.db.get(target.id);
  if (post === null) throw new ConvexError("That post no longer exists.");
  return post;
}

/**
 * One moderation action on a reported post or account:
 * - `dismiss` closes its reports and changes nothing else;
 * - `remove` takes a post down ("Removed by moderators" to its author; the
 *   text is kept so `restore` can bring it back);
 * - `approve` releases a held post: it is published as if just posted;
 * - `suspend` suspends an account, or a post's author;
 * - `restore` and `unsuspend` reverse a removal or a suspension.
 */
export const act = mutation({
  args: { target: vModTarget, action: vModAction, note: v.union(v.string(), v.null()) },
  returns: v.null(),
  handler: async (ctx, { target, action, note }) => {
    const moderator = await requireRole(ctx, "moderator");
    const text = note?.trim() || null;
    if (text && text.length > MAX_REPORT_NOTE_CHARS) {
      throw new ConvexError(`Keep the note under ${MAX_REPORT_NOTE_CHARS} characters.`);
    }
    let logged: ModTarget = target;
    const record = async (a: ModAction) =>
      await ctx.db.insert("modActions", { moderatorId: moderator._id, action: a, target: logged, note: text });

    switch (action) {
      case "dismiss":
        await resolveReports(ctx, target.id, "dismissed", moderator._id);
        break;
      case "remove": {
        const c = await loadCollection(ctx, target);
        if (c) {
          if (c.removedAt) throw new ConvexError("That collection is already removed.");
          await ctx.db.patch(c._id, { removedAt: Date.now(), listed: false });
          await resolveReports(ctx, c._id, "removed", moderator._id);
          break;
        }
        const post = await loadPost(ctx, target);
        if (post.removedAt) throw new ConvexError("That post is already removed.");
        await ctx.db.patch(post._id, { removedAt: Date.now(), removedReason: "moderator" });
        await resolveReports(ctx, post._id, "removed", moderator._id);
        break;
      }
      case "restore": {
        const c = await loadCollection(ctx, target);
        if (c) {
          if (!c.removedAt) throw new ConvexError("That collection isn't removed.");
          await ctx.db.patch(c._id, { removedAt: null, listed: isListed({ ...c, removedAt: null }) });
          break;
        }
        const post = await loadPost(ctx, target);
        if (post.removedReason !== "moderator") throw new ConvexError("Only posts removed by moderators can be restored.");
        await ctx.db.patch(post._id, { removedAt: null, removedReason: null });
        break;
      }
      case "approve": {
        const c = await loadCollection(ctx, target);
        if (c) {
          if (!c.heldAt) throw new ConvexError("That collection isn't held.");
          await ctx.db.patch(c._id, { heldAt: null, listed: isListed({ ...c, heldAt: null }) });
          await resolveReports(ctx, c._id, "approved", moderator._id);
          break;
        }
        const post = await loadPost(ctx, target);
        if (!post.heldAt) throw new ConvexError("That post isn't held.");
        await ctx.db.patch(post._id, { heldAt: null });
        await resolveReports(ctx, post._id, "approved", moderator._id);
        break;
      }
      case "suspend": {
        const userId =
          target.kind === "user"
            ? target.id
            : target.kind === "collection"
              ? (await loadCollection(ctx, target))!.ownerId
              : (await loadPost(ctx, target)).authorId;
        const user = await suspendable(ctx, moderator, userId);
        if (!user.suspendedAt) await ctx.db.patch(user._id, { suspendedAt: Date.now() });
        await resolveReports(ctx, target.id, "suspended", moderator._id);
        if (target.kind !== "user") await resolveReports(ctx, user._id, "suspended", moderator._id);
        logged = { kind: "user", id: user._id };
        break;
      }
      case "unsuspend": {
        if (target.kind !== "user") throw new ConvexError("That action applies to accounts.");
        const user = await ctx.db.get(target.id);
        if (user === null) throw new ConvexError("That account doesn't exist.");
        await ctx.db.patch(user._id, { suspendedAt: null });
        break;
      }
    }
    await record(action);
    return null;
  },
});
