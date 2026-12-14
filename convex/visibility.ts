import type { Doc, Id } from "./_generated/dataModel";
import type { QueryCtx } from "./_generated/server";
import { postCounts, postSources, toPublicUser, type PostView, type QuotedPost } from "./model";
import type { Anchor, MuteKind } from "./schema";
import { matchesMutedWord } from "../lib/source";

/**
 * The one place that decides who sees which post. Every query that returns
 * posts goes through `toVisibleViews`.
 *
 * - A removed post (deleted by its author while it has replies, or removed
 *   by moderators) is a tombstone: hidden from lists, shown in threads.
 * - A suspended author's posts are hidden from everyone but the author, and
 *   so is a post held for review.
 * - When either of two people blocks the other, neither sees the other's
 *   posts anywhere, threads included.
 * - In feeds (`mode.feed`), posts by muted accounts, about muted
 *   repositories or containing muted words are hidden too. Elsewhere, such
 *   as on a muted person's profile, they still show.
 * - A quote post shows what it quotes only if that post passes these rules
 *   too, and isn't removed; otherwise "This post is unavailable".
 */

export type ViewMode = {
  /** Show removed posts as tombstones (threads) rather than dropping them (lists). */
  tombstones: boolean;
  /** Apply the viewer's mutes: Home feeds and notifications. */
  feed?: boolean;
};

/** At most this many muted words are kept per person. */
export const MAX_MUTED_WORDS = 200;

/** Whether `a` blocks `b` or `b` blocks `a`. */
export async function blockedPair(ctx: QueryCtx, a: Id<"users">, b: Id<"users">): Promise<boolean> {
  if (a === b) return false;
  const row = async (blockerId: Id<"users">, blockedId: Id<"users">) =>
    await ctx.db
      .query("blocks")
      .withIndex("by_pair", (q) => q.eq("blockerId", blockerId).eq("blockedId", blockedId))
      .unique();
  return (await row(a, b)) !== null || (await row(b, a)) !== null;
}

/** Whether `userId` has muted `value` of `kind`. */
export async function hasMute(ctx: QueryCtx, userId: Id<"users">, kind: MuteKind, value: string): Promise<boolean> {
  const row = await ctx.db
    .query("mutes")
    .withIndex("by_user_kind_value", (q) => q.eq("userId", userId).eq("kind", kind).eq("value", value))
    .unique();
  return row !== null;
}

/**
 * One viewer's rules for one request, with each lookup cached: authors,
 * blocks, muted accounts and repositories, and muted words.
 */
export class ViewerRules {
  private users = new Map<Id<"users">, Doc<"users"> | null>();
  private blocks = new Map<Id<"users">, boolean>();
  private mutedUsers = new Map<Id<"users">, boolean>();
  private mutedRepos = new Map<string, boolean>();
  private words: string[] | null = null;
  private roles = new Map<string, Doc<"repoRoles">["role"]>();

  constructor(
    private ctx: QueryCtx,
    readonly viewerId: Id<"users"> | null,
  ) {}

  /** Who `userId` is to a repository (F47), once per pair per request. */
  async role(repoKey: string, userId: Id<"users">): Promise<Doc<"repoRoles">["role"]> {
    const key = `${repoKey} ${userId}`;
    if (!this.roles.has(key)) {
      const row = await this.ctx.db
        .query("repoRoles")
        .withIndex("by_pair", (q) => q.eq("repoKey", repoKey).eq("userId", userId))
        .unique();
      this.roles.set(key, row?.role ?? null);
    }
    return this.roles.get(key) ?? null;
  }

  async user(id: Id<"users">): Promise<Doc<"users"> | null> {
    if (!this.users.has(id)) this.users.set(id, await this.ctx.db.get(id));
    return this.users.get(id) ?? null;
  }

  /** Whether the viewer and `userId` block each other, either way. */
  async blocked(userId: Id<"users">): Promise<boolean> {
    if (this.viewerId === null || userId === this.viewerId) return false;
    if (!this.blocks.has(userId)) this.blocks.set(userId, await blockedPair(this.ctx, this.viewerId, userId));
    return this.blocks.get(userId)!;
  }

  async mutedUser(userId: Id<"users">): Promise<boolean> {
    if (this.viewerId === null || userId === this.viewerId) return false;
    if (!this.mutedUsers.has(userId)) {
      this.mutedUsers.set(userId, await hasMute(this.ctx, this.viewerId, "user", userId));
    }
    return this.mutedUsers.get(userId)!;
  }

  async mutedRepo(key: string): Promise<boolean> {
    if (this.viewerId === null) return false;
    if (!this.mutedRepos.has(key)) this.mutedRepos.set(key, await hasMute(this.ctx, this.viewerId, "repo", key));
    return this.mutedRepos.get(key)!;
  }

  async mutedText(text: string): Promise<boolean> {
    const viewerId = this.viewerId;
    if (viewerId === null) return false;
    if (this.words === null) {
      const rows = await this.ctx.db
        .query("mutes")
        .withIndex("by_user_kind_value", (q) => q.eq("userId", viewerId).eq("kind", "word"))
        .take(MAX_MUTED_WORDS);
      this.words = rows.map((r) => r.value);
    }
    return matchesMutedWord(text, this.words);
  }

  /** Whether the viewer may see `post` at all (as content or as a tombstone). */
  async canSee(post: Doc<"posts">): Promise<boolean> {
    if (post.heldAt && post.authorId !== this.viewerId) return false;
    const author = await this.user(post.authorId);
    if (author !== null && !!author.suspendedAt && author._id !== this.viewerId) return false;
    return !(await this.blocked(post.authorId));
  }

  /** Whether the viewer's mutes keep `post` out of their feeds. Their own posts never are. */
  async muted(post: Doc<"posts">): Promise<boolean> {
    if (post.authorId === this.viewerId) return false;
    return (
      (await this.mutedUser(post.authorId)) ||
      (post.repoKey !== null && (await this.mutedRepo(post.repoKey))) ||
      (await this.mutedText(post.body))
    );
  }
}

/** Whether `viewerId` may see `post` at all (as content or as a tombstone). */
export async function canSee(ctx: QueryCtx, viewerId: Id<"users"> | null, post: Doc<"posts">): Promise<boolean> {
  return await new ViewerRules(ctx, viewerId).canSee(post);
}

/**
 * Filters `posts` for `viewerId` and turns them into views, in order. Pass
 * `rules` to share its lookups across several calls in one request.
 */
export async function toVisibleViews(
  ctx: QueryCtx,
  viewerId: Id<"users"> | null,
  posts: Doc<"posts">[],
  mode: ViewMode,
  rules: ViewerRules = new ViewerRules(ctx, viewerId),
): Promise<PostView[]> {
  const views: PostView[] = [];
  for (const post of posts) {
    if (post.removedAt && !mode.tombstones) continue;
    if (!(await rules.canSee(post))) continue;
    if (mode.feed && (await rules.muted(post))) continue;
    views.push(await buildView(ctx, rules, viewerId, post, await rules.user(post.authorId)));
  }
  return views;
}

async function buildView(
  ctx: QueryCtx,
  rules: ViewerRules,
  viewerId: Id<"users"> | null,
  post: Doc<"posts">,
  author: Doc<"users"> | null,
): Promise<PostView> {
  const replyToId = post.replyToId ?? null;
  let replyToLogin: string | null = null;
  let anchorExcerpt: PostView["anchorExcerpt"] = null;
  if (replyToId) {
    const parent = await ctx.db.get(replyToId);
    const parentAuthor = parent && !parent.removedAt ? await rules.user(parent.authorId) : null;
    replyToLogin = parentAuthor?.login ?? null;
    if (post.anchor && parent && parentAuthor) anchorExcerpt = excerptOf(parent, post.anchor);
  }
  const reaction =
    viewerId === null
      ? null
      : await ctx.db
          .query("reactions")
          .withIndex("by_post_user", (q) => q.eq("postId", post._id).eq("userId", viewerId))
          .unique();
  const bookmark =
    viewerId === null
      ? null
      : await ctx.db
          .query("bookmarks")
          .withIndex("by_pair", (q) => q.eq("userId", viewerId).eq("postId", post._id))
          .unique();
  const repost =
    viewerId === null
      ? null
      : await ctx.db
          .query("reposts")
          .withIndex("by_pair", (q) => q.eq("userId", viewerId).eq("postId", post._id))
          .unique();
  const removed = post.removedAt ? (post.removedReason ?? "author") : null;
  const vote =
    viewerId === null || !post.poll || removed
      ? null
      : await ctx.db
          .query("pollVotes")
          .withIndex("by_post_user", (q) => q.eq("postId", post._id).eq("userId", viewerId))
          .unique();
  const quoted = post.quoteOfId && !removed ? await quotedView(ctx, rules, post.quoteOfId) : null;
  // A badge only on posts about the repository the role is for.
  const role = post.repoKey && !removed && author ? await rules.role(post.repoKey, post.authorId) : null;
  const images: PostView["images"] = [];
  for (const image of removed ? [] : (post.images ?? [])) {
    const url = await ctx.storage.getUrl(image.storageId);
    if (url) images.push({ url, durationMs: image.durationMs ?? null });
  }
  return {
    _id: post._id,
    createdAt: post.createdAt ?? post._creationTime,
    body: removed ? "" : post.body,
    sources: removed ? [] : postSources(post),
    isReply: post.isReply ?? false,
    replyToId,
    rootId: post.rootId ?? null,
    replyToLogin,
    ...postCounts(post),
    question: post.kind === "question",
    acceptedReplyId: post.acceptedReplyId ?? null,
    threadIndex: post.threadIndex ?? null,
    threadCount: post.threadCount ?? 0,
    anchor: removed ? null : (post.anchor ?? null),
    anchorExcerpt: removed ? null : anchorExcerpt,
    anchorCounts: removed ? [] : (post.anchorCounts ?? []),
    quoted,
    author: removed || author === null ? null : toPublicUser(author),
    authorRole: role ? { role, repo: repoNameOf(post) } : null,
    viewerReaction: reaction?.kind ?? null,
    viewerBookmarked: bookmark !== null,
    viewerReposted: repost !== null,
    held: !!post.heldAt,
    viewerIsAuthor: viewerId === post.authorId,
    pinned: !removed && author?.pinnedPostId === post._id,
    editedAt: removed ? null : (post.editedAt ?? null),
    diff: removed ? null : (post.diff ?? null),
    original: removed ? null : (post.original ?? null),
    images,
    poll: removed ? null : pollView(post, viewerId, vote?.option ?? null),
    removed,
  };
}

/** The repository a post is about, as `owner/repo` in GitHub's own case where the post has it. */
export function repoNameOf(post: Doc<"posts">): string {
  const source = postSources(post)[0];
  if (source) return `${source.owner}/${source.repo}`;
  if (post.diff) return `${post.diff.owner}/${post.diff.repo}`;
  return (post.repoKey ?? "").replace(/^github:/, "");
}

/** A post's poll as the viewer sees it: counts only once they've voted, it has closed, or to its author. */
function pollView(post: Doc<"posts">, viewerId: Id<"users"> | null, viewerVote: number | null): PostView["poll"] {
  const poll = post.poll;
  if (!poll) return null;
  const closed = !!poll.closed || Date.now() >= poll.closesAt;
  const results = closed || viewerVote !== null || viewerId === post.authorId;
  return {
    options: poll.options.map((o) => ({ text: o.text, votes: results ? o.votes : null, source: o.source ?? null })),
    total: poll.total,
    closesAt: poll.closesAt,
    closed,
    viewerVote,
  };
}

/** The lines a line comment is about, cut from its parent's stored code. */
function excerptOf(parent: Doc<"posts">, anchor: Anchor): PostView["anchorExcerpt"] {
  const source = postSources(parent)[anchor.sourceIndex];
  if (!source) return null;
  const lines = source.code.split("\n");
  const code = lines.slice(anchor.startLine - source.startLine, anchor.endLine - source.startLine + 1).join("\n");
  return { path: source.path, language: source.language, startLine: anchor.startLine, code };
}

/** The compact form of the post a quote post quotes, if the viewer may see it. */
async function quotedView(ctx: QueryCtx, rules: ViewerRules, quoteOfId: Id<"posts">): Promise<QuotedPost> {
  const post = await ctx.db.get(quoteOfId);
  if (post === null || post.removedAt || !(await rules.canSee(post))) return { available: false };
  const author = await rules.user(post.authorId);
  if (author === null) return { available: false };
  return {
    available: true,
    _id: post._id,
    createdAt: post.createdAt ?? post._creationTime,
    body: post.body,
    sources: postSources(post),
    author: toPublicUser(author),
    isReply: post.isReply ?? false,
  };
}

/** Whether a collection is shown to everyone: public, not removed and not held. */
export function isListed(c: Pick<Doc<"collections">, "visibility" | "removedAt" | "heldAt">): boolean {
  return c.visibility === "public" && !c.removedAt && !c.heldAt;
}

/**
 * Whether `viewerId` may see a collection. Its owner always can. Anyone
 * else needs it listed, its owner not suspended, and no block either way.
 */
export async function canSeeCollection(
  ctx: QueryCtx,
  viewerId: Id<"users"> | null,
  collection: Doc<"collections">,
): Promise<boolean> {
  if (viewerId === collection.ownerId) return true;
  if (!collection.listed) return false;
  const owner = await ctx.db.get(collection.ownerId);
  if (owner === null || owner.suspendedAt) return false;
  return viewerId === null || !(await blockedPair(ctx, viewerId, collection.ownerId));
}
