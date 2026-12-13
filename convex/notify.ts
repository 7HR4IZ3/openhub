import type { Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import type { NotificationKind } from "./schema";
import { blockedPair, hasMute } from "./visibility";

const MAX_ACTORS = 3;
const DAY = 24 * 60 * 60 * 1000;

export type NotifyInput = {
  /** Who receives it. */
  userId: Id<"users">;
  /** Who did it. */
  actorId: Id<"users">;
  kind: NotificationKind;
  /** The post it is about: the one reacted to, replied to, quoted or mentioned in. */
  postId: Id<"posts"> | null;
};

/** Groups follows by day and everything else by kind and post. */
export function groupKeyFor(kind: NotificationKind, postId: Id<"posts"> | null, now: number): string {
  return kind === "follow" ? `follow:${Math.floor(now / DAY)}` : `${kind}:${postId}`;
}

/**
 * Records a notification, folding it into the recipient's group for the same
 * kind and post. Skips your own actions, suspended actors, blocked pairs and
 * accounts the recipient muted. Called from triggers, inside the write that
 * causes it.
 */
export async function notify(ctx: MutationCtx, input: NotifyInput): Promise<void> {
  const { userId, actorId, kind, postId } = input;
  if (userId === actorId) return;
  const actor = await ctx.db.get(actorId);
  if (actor === null || actor.suspendedAt) return;
  if ((await blockedPair(ctx, userId, actorId)) || (await hasMute(ctx, userId, "user", actorId))) return;

  const now = Date.now();
  const groupKey = groupKeyFor(kind, postId, now);
  const group = await ctx.db
    .query("notifications")
    .withIndex("by_user_group", (q) => q.eq("userId", userId).eq("groupKey", groupKey))
    .unique();

  let becameUnread: boolean;
  if (group === null) {
    await ctx.db.insert("notifications", {
      userId,
      kind,
      groupKey,
      postId,
      actorIds: [actorId],
      count: 1,
      latestAt: now,
      readAt: null,
    });
    becameUnread = true;
  } else {
    const seen = group.actorIds.includes(actorId);
    await ctx.db.patch(group._id, {
      actorIds: [actorId, ...group.actorIds.filter((id) => id !== actorId)].slice(0, MAX_ACTORS),
      count: seen ? group.count : group.count + 1,
      latestAt: now,
      readAt: null,
    });
    becameUnread = group.readAt !== null;
  }
  if (becameUnread) await changeUnread(ctx, userId, 1);
}

export async function changeUnread(ctx: MutationCtx, userId: Id<"users">, by: number | "reset"): Promise<void> {
  const inbox = await ctx.db
    .query("inboxes")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .unique();
  const unread = by === "reset" ? 0 : Math.max(0, (inbox?.unread ?? 0) + by);
  if (inbox === null) {
    if (unread > 0) await ctx.db.insert("inboxes", { userId, unread });
  } else if (inbox.unread !== unread) {
    await ctx.db.patch(inbox._id, { unread });
  }
}
