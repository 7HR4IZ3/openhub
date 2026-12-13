import { ConvexError, v, type Infer } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import {
  vPostSource,
  vReactionCounts,
  vReactionKind,
  type PostSource,
  type ReactionCounts,
} from "./schema";

export const MAX_POST_CHARS = 4000;

export const vPublicUser = v.object({
  _id: v.id("users"),
  login: v.string(),
  name: v.union(v.string(), v.null()),
  avatarUrl: v.union(v.string(), v.null()),
  joinedAt: v.number(),
});
export type PublicUser = Infer<typeof vPublicUser>;

export function toPublicUser(user: Doc<"users">): PublicUser {
  return {
    _id: user._id,
    login: user.login,
    name: user.name,
    avatarUrl: user.avatarUrl,
    joinedAt: user._creationTime,
  };
}

export function emptyReactionCounts(): ReactionCounts {
  return { like: 0, til: 0, bug: 0, clean: 0, wow: 0 };
}

export const vPostView = v.object({
  _id: v.id("posts"),
  /** When the post was written (a migrated comment keeps its original time). */
  createdAt: v.number(),
  body: v.string(),
  sources: v.array(vPostSource),
  isReply: v.boolean(),
  replyToId: v.union(v.id("posts"), v.null()),
  rootId: v.union(v.id("posts"), v.null()),
  /** The login of the person this replies to, for "Replying to @login". */
  replyToLogin: v.union(v.string(), v.null()),
  reactionCounts: vReactionCounts,
  reactionTotal: v.number(),
  replyCount: v.number(),
  author: v.union(vPublicUser, v.null()),
  viewerReaction: v.union(vReactionKind, v.null()),
  viewerBookmarked: v.boolean(),
  viewerIsAuthor: v.boolean(),
  /** Set when the post is a tombstone: its content is gone, its thread stays. */
  removed: v.union(v.literal("author"), v.literal("moderator"), v.null()),
});
export type PostView = Infer<typeof vPostView>;

/**
 * Reads a post in either shape while the v3 migrations run: `sources` or the
 * v2 `source`, and reaction or like counts.
 */
export function postSources(post: Doc<"posts">): PostSource[] {
  if (post.sources !== undefined) return post.sources;
  return post.source ? [{ kind: "lines", ...post.source }] : [];
}

export function postCounts(post: Doc<"posts">) {
  const reactionCounts = post.reactionCounts ?? { ...emptyReactionCounts(), like: post.likeCount ?? 0 };
  return {
    reactionCounts,
    reactionTotal: post.reactionTotal ?? post.likeCount ?? 0,
    replyCount: post.replyCount ?? post.commentCount ?? 0,
  };
}

/** Trims and validates user-written text. Throws a readable error. */
export function cleanText(text: string, max: number, label: string): string {
  const trimmed = text.trim();
  if (trimmed.length === 0) throw new ConvexError(`${label} can't be empty.`);
  if (trimmed.length > max) throw new ConvexError(`${label} is longer than ${max} characters.`);
  return trimmed;
}
