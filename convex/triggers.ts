import { Triggers } from "convex-helpers/server/triggers";
import { internal } from "./_generated/api";
import type { DataModel, Doc, Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { extractMentions } from "../lib/source";
import { emptyReactionCounts } from "./model";
import { addCodeRefs, deleteCodeRefs } from "./codeRefs";
import { countPost, counts } from "./repoStats";
import { addPostTags, deletePostTags } from "./tagWrite";
import type { Anchor, AnchorCount } from "./schema";
import { notify } from "./notify";
import { addFeedItem } from "./feedWrite";
import { fanoutPool } from "./pools";
import { requestRoleCheck } from "./roleWrite";

/**
 * Denormalised counts and side effects, run in the same transaction as the
 * write that causes them. Count patches go through `innerDb` so they don't
 * fire the posts trigger again.
 */
export type WriteCtx = MutationCtx & {
  /** Set by migrations: keep counts, but send no notifications. */
  quiet?: boolean;
};

export const triggers = new Triggers<DataModel, WriteCtx>();

type TriggerCtx = WriteCtx & { innerDb: MutationCtx["db"] };
type Counter = "replyCount" | "repostCount" | "quoteCount" | "bookmarkCount" | "threadCount";

async function bump(ctx: TriggerCtx, postId: Id<"posts">, field: Counter, by: 1 | -1): Promise<Doc<"posts"> | null> {
  const post = await ctx.db.get(postId);
  if (post === null) return null;
  // Counts start from the v3 fields only: the migrations add v2 likes and
  // comments through these same triggers.
  const next = Math.max(0, (post[field] ?? 0) + by);
  await ctx.innerDb.patch(postId, { [field]: next });
  return { ...post, [field]: next };
}

/**
 * What happens when a post goes public: at once for most posts, and when a
 * moderator approves it for a held one.
 */
/** At most this many ranges of a post's code keep a line-comment count. */
export const MAX_ANCHOR_RANGES = 50;

/** Counts a line comment on its parent's range, or takes it away. */
async function countAnchor(ctx: TriggerCtx, parentId: Id<"posts">, anchor: Anchor, by: 1 | -1) {
  const parent = await ctx.db.get(parentId);
  if (parent === null) return;
  const same = (a: AnchorCount) =>
    a.sourceIndex === anchor.sourceIndex && a.startLine === anchor.startLine && a.endLine === anchor.endLine;
  const counts = parent.anchorCounts ?? [];
  const existing = counts.find(same);
  let next: AnchorCount[];
  if (existing) {
    next = counts.map((a) => (same(a) ? { ...a, count: a.count + by } : a)).filter((a) => a.count > 0);
  } else if (by === 1 && counts.length < MAX_ANCHOR_RANGES) {
    next = [...counts, { ...anchor, count: 1 }];
  } else {
    // Past the cap the comment is still saved and listed; its range just gets no count.
    return;
  }
  await ctx.innerDb.patch(parentId, { anchorCounts: next });
}

async function publish(ctx: TriggerCtx, postId: Id<"posts">, post: Doc<"posts">) {
  // Who the author is to the repository, for a maintainer badge (F47).
  if (post.repoKey && !post.removedAt) await requestRoleCheck(ctx, post.repoKey, post.authorId);
  const parent = post.replyToId ? await bump(ctx, post.replyToId, "replyCount", 1) : null;
  if (parent && post.anchor) await countAnchor(ctx, parent._id, post.anchor, 1);
  const quoted = post.quoteOfId ? await bump(ctx, post.quoteOfId, "quoteCount", 1) : null;
  if (!ctx.quiet) {
    if (parent)
      await notify(ctx, { userId: parent.authorId, actorId: post.authorId, kind: "reply", postId: parent._id });
    if (quoted)
      await notify(ctx, { userId: quoted.authorId, actorId: post.authorId, kind: "quote", postId: quoted._id });
    const notified = [parent?.authorId, quoted?.authorId].filter((id) => id !== undefined);
    await notifyMentions(ctx, post.authorId, postId, post.body, notified);
  }
  if (post.isReply === false) {
    // Your own post is in your Following feed at once; everyone else's copy comes from the fan-out job.
    await addFeedItem(ctx, {
      ownerId: post.authorId,
      postId,
      reason: "author",
      actorId: post.authorId,
      repoKey: null,
      at: post._creationTime,
    });
    await fanoutPool.enqueueMutation(ctx, internal.fanout.fanOutPost, { postId });
  }
}

triggers.register("posts", async (ctx, change) => {
  if (change.operation === "insert") {
    // Numbering needs every continuation counted at once, held or not.
    const { threadIndex, rootId } = change.newDoc;
    if (threadIndex && rootId) await bump(ctx, rootId, "threadCount", 1);
    // Held and removed posts are filtered when read, so every post's code is recorded.
    await addCodeRefs(ctx, change.id, change.newDoc);
    await addPostTags(ctx, change.id, change.newDoc);
    if (counts(change.newDoc)) await countPost(ctx, change.newDoc, 1);
    // A held post is counted, notified and fanned out once it is approved.
    if (!change.newDoc.heldAt) await publish(ctx, change.id, change.newDoc);
  } else if (change.operation === "update") {
    if (change.oldDoc.heldAt && !change.newDoc.heldAt) await publish(ctx, change.id, change.newDoc);
    // Approved, removed or restored: the repository hub's counts follow.
    const was = counts(change.oldDoc);
    if (was !== counts(change.newDoc)) await countPost(ctx, was ? change.oldDoc : change.newDoc, was ? -1 : 1);
    // An edit notifies only the people it mentions for the first time.
    const edited = change.newDoc.editedAt !== change.oldDoc.editedAt && change.newDoc.body !== change.oldDoc.body;
    if (edited && !change.newDoc.heldAt && !change.newDoc.removedAt && !ctx.quiet) {
      const before = new Set(extractMentions(change.oldDoc.body));
      await notifyMentions(ctx, change.newDoc.authorId, change.id, change.newDoc.body, [], before);
    }
    // An edit re-tags the post, since its hashtags may have changed.
    if (edited && !change.newDoc.isReply && !change.newDoc.removedAt) {
      await deletePostTags(ctx, change.id);
      await addPostTags(ctx, change.id, change.newDoc);
    }
    // A deleted or removed answer is no longer accepted.
    if (!change.oldDoc.removedAt && change.newDoc.removedAt) await unaccept(ctx, change.newDoc, change.id);
  } else if (change.operation === "delete") {
    const post = change.oldDoc;
    // A held post was never counted: there is nothing to undo.
    if (post.replyToId && !post.heldAt) {
      if (post.anchor) await countAnchor(ctx, post.replyToId, post.anchor, -1);
      const parent = await bump(ctx, post.replyToId, "replyCount", -1);
      // A tombstone has no reason to stay once its last reply is gone.
      if (parent?.removedReason === "author" && parent.replyCount === 0) await ctx.db.delete(parent._id);
    }
    if (post.quoteOfId && !post.heldAt) await bump(ctx, post.quoteOfId, "quoteCount", -1);
    await deleteCodeRefs(ctx, change.id);
    await deletePostTags(ctx, change.id);
    if (counts(post)) await countPost(ctx, post, -1);
    await unaccept(ctx, post, change.id);
    // Only the last continuation can be deleted outright (earlier ones have a reply), so numbers stay 1…n.
    if (post.threadIndex && post.rootId) await bump(ctx, post.rootId, "threadCount", -1);
    await ctx.scheduler.runAfter(0, internal.posts.deleteChildren, { postId: change.id });
  }
});

/** Clears a question's accepted answer when that answer goes away. */
async function unaccept(ctx: TriggerCtx, reply: Doc<"posts">, replyId: Id<"posts">) {
  if (!reply.replyToId) return;
  const question = await ctx.db.get(reply.replyToId);
  if (question?.acceptedReplyId === replyId) await ctx.innerDb.patch(question._id, { acceptedReplyId: null });
}

/** Notifies people mentioned in a new post, except whoever the reply or quote notification already reached. */
async function notifyMentions(
  ctx: TriggerCtx,
  authorId: Id<"users">,
  postId: Id<"posts">,
  body: string,
  alreadyNotified: Id<"users">[],
  skipLogins: Set<string> = new Set(),
) {
  for (const login of extractMentions(body)) {
    if (skipLogins.has(login)) continue;
    const target =
      (await ctx.db
        .query("users")
        .withIndex("by_login_lower", (q) => q.eq("loginLower", login))
        .first()) ??
      (await ctx.db
        .query("users")
        .withIndex("by_login", (q) => q.eq("login", login))
        .first());
    if (target && !alreadyNotified.includes(target._id)) {
      await notify(ctx, { userId: target._id, actorId: authorId, kind: "mention", postId });
    }
  }
}

triggers.register("reactions", async (ctx, change) => {
  const postId = change.newDoc?.postId ?? change.oldDoc!.postId;
  const post = await ctx.db.get(postId);
  if (post === null) return;
  const counts = { ...emptyReactionCounts(), ...post.reactionCounts };
  let total = post.reactionTotal ?? 0;
  if (change.oldDoc) {
    counts[change.oldDoc.kind] = Math.max(0, counts[change.oldDoc.kind] - 1);
    total -= 1;
  }
  if (change.newDoc) {
    counts[change.newDoc.kind] += 1;
    total += 1;
  }
  await ctx.innerDb.patch(postId, { reactionCounts: counts, reactionTotal: Math.max(0, total) });
  // Only a new reaction notifies: changing its kind or removing it doesn't.
  if (change.operation === "insert" && !ctx.quiet) {
    await notify(ctx, { userId: post.authorId, actorId: change.newDoc.userId, kind: "reaction", postId });
  }
});

triggers.register("pollVotes", async (ctx, change) => {
  const postId = change.newDoc?.postId ?? change.oldDoc!.postId;
  const post = await ctx.db.get(postId);
  if (!post?.poll) return;
  const delta = (change.newDoc ? 1 : 0) - (change.oldDoc ? 1 : 0);
  const options = post.poll.options.map((o, i) => {
    let votes = o.votes;
    if (change.oldDoc?.option === i) votes -= 1;
    if (change.newDoc?.option === i) votes += 1;
    return { ...o, votes: Math.max(0, votes) };
  });
  await ctx.innerDb.patch(postId, { poll: { ...post.poll, options, total: Math.max(0, post.poll.total + delta) } });
});

triggers.register("reposts", async (ctx, change) => {
  if (change.operation === "insert") {
    const { userId, postId, _creationTime: at } = change.newDoc;
    const post = await bump(ctx, postId, "repostCount", 1);
    if (post === null) return;
    if (!ctx.quiet) await notify(ctx, { userId: post.authorId, actorId: userId, kind: "repost", postId });
    // Like a post, a repost is in the reposter's own feed at once and reaches their followers through the fan-out job.
    await addFeedItem(ctx, { ownerId: userId, postId, reason: "repost", actorId: userId, repoKey: null, at });
    await fanoutPool.enqueueMutation(ctx, internal.fanout.fanOutRepost, { postId, actorId: userId, at });
  } else if (change.operation === "delete") {
    const { userId, postId } = change.oldDoc;
    const post = await bump(ctx, postId, "repostCount", -1);
    // A deleted post's feed items go with its other children.
    if (post !== null) {
      await fanoutPool.enqueueMutation(ctx, internal.fanout.removeRepost, { postId, actorId: userId });
    }
  }
});

triggers.register("collectionItems", async (ctx, change) => {
  const by = change.operation === "insert" ? 1 : change.operation === "delete" ? -1 : 0;
  if (by === 0) return;
  const collectionId = (change.newDoc ?? change.oldDoc)!.collectionId;
  const collection = await ctx.db.get(collectionId);
  // Items of a deleted collection are removed after it is gone.
  if (collection) await ctx.innerDb.patch(collectionId, { itemCount: Math.max(0, collection.itemCount + by) });
});

async function countFolder(ctx: TriggerCtx, folderId: Id<"bookmarkFolders"> | null | undefined, by: 1 | -1) {
  if (!folderId) return;
  const folder = await ctx.db.get(folderId);
  // A deleted folder's bookmarks are moved out after it is gone.
  if (folder) await ctx.innerDb.patch(folderId, { count: Math.max(0, folder.count + by) });
}

triggers.register("bookmarks", async (ctx, change) => {
  if (change.operation === "insert") {
    await bump(ctx, change.newDoc.postId, "bookmarkCount", 1);
    await countFolder(ctx, change.newDoc.folderId, 1);
  } else if (change.operation === "delete") {
    await bump(ctx, change.oldDoc.postId, "bookmarkCount", -1);
    await countFolder(ctx, change.oldDoc.folderId, -1);
  } else if ((change.oldDoc.folderId ?? null) !== (change.newDoc.folderId ?? null)) {
    await countFolder(ctx, change.oldDoc.folderId, -1);
    await countFolder(ctx, change.newDoc.folderId, 1);
  }
});

triggers.register("follows", async (ctx, change) => {
  const row = change.newDoc ?? change.oldDoc!;
  const by = change.operation === "insert" ? 1 : change.operation === "delete" ? -1 : 0;
  if (by === 0) return;
  const [follower, followee] = await Promise.all([ctx.db.get(row.followerId), ctx.db.get(row.followeeId)]);
  if (follower) {
    await ctx.innerDb.patch(follower._id, { followingCount: Math.max(0, (follower.followingCount ?? 0) + by) });
  }
  if (followee) {
    await ctx.innerDb.patch(followee._id, { followerCount: Math.max(0, (followee.followerCount ?? 0) + by) });
  }
  if (by === 1 && !ctx.quiet) {
    await notify(ctx, { userId: row.followeeId, actorId: row.followerId, kind: "follow", postId: null });
  }
  if (by === 1) {
    await fanoutPool.enqueueMutation(ctx, internal.fanout.backfill, {
      ownerId: row.followerId,
      authorId: row.followeeId,
      repoKey: null,
    });
  } else {
    await fanoutPool.enqueueMutation(ctx, internal.fanout.removeFrom, {
      ownerId: row.followerId,
      actorId: row.followeeId,
      repoKey: null,
    });
  }
});

triggers.register("repoFollows", async (ctx, change) => {
  const row = change.newDoc ?? change.oldDoc!;
  const by = change.operation === "insert" ? 1 : change.operation === "delete" ? -1 : 0;
  if (by === 0) return;
  const stats = await ctx.db
    .query("repoStats")
    .withIndex("by_repo", (q) => q.eq("repoKey", row.repoKey))
    .unique();
  if (stats) await ctx.innerDb.patch(stats._id, { followerCount: Math.max(0, stats.followerCount + by) });
  if (by === 1) {
    await fanoutPool.enqueueMutation(ctx, internal.fanout.backfill, {
      ownerId: row.userId,
      authorId: null,
      repoKey: row.repoKey,
    });
  } else {
    await fanoutPool.enqueueMutation(ctx, internal.fanout.removeFrom, {
      ownerId: row.userId,
      actorId: null,
      repoKey: row.repoKey,
    });
  }
});

triggers.register("tagFollows", async (ctx, change) => {
  const row = change.newDoc ?? change.oldDoc!;
  const by = change.operation === "insert" ? 1 : change.operation === "delete" ? -1 : 0;
  if (by === 0) return;
  const stats = await ctx.db
    .query("tagStats")
    .withIndex("by_tag", (q) => q.eq("tag", row.tag))
    .unique();
  if (stats) await ctx.innerDb.patch(stats._id, { followerCount: Math.max(0, stats.followerCount + by) });
  else if (by === 1) await ctx.innerDb.insert("tagStats", { tag: row.tag, followerCount: 1 });
  if (by === 1) {
    await fanoutPool.enqueueMutation(ctx, internal.fanout.backfillTag, { ownerId: row.userId, tag: row.tag });
  } else {
    await fanoutPool.enqueueMutation(ctx, internal.fanout.removeTag, { ownerId: row.userId, tag: row.tag });
  }
});
