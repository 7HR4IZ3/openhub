import { ConvexError, v, type Infer } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import {
  MAX_POLL_OPTION_CHARS,
  MAX_POLL_OPTIONS,
  MIN_POLL_OPTIONS,
  normalizeOriginal,
  originalProblem,
  POLL_DURATIONS,
  type OriginalCode,
} from "../lib/source";
import {
  vAnchor,
  vAnchorCount,
  vOriginal,
  vPostDiff,
  vPostSource,
  vReactionCounts,
  vReactionKind,
  vRepoRole,
  type PostSource,
  type ReactionCounts,
} from "./schema";

export const MAX_POST_CHARS = 4000;

/**
 * Where code lives, without the code: what the client sends when it quotes
 * or saves lines. The server fetches the code itself (`convex/quote.ts`).
 */
export const vSourceRef = v.object({
  owner: v.string(),
  repo: v.string(),
  commitSha: v.string(),
  /** The branch or tag the author was reading, for display only. */
  ref: v.union(v.string(), v.null()),
  path: v.string(),
  startLine: v.number(),
  endLine: v.number(),
  /** A suggested change: the author's replacement for these lines. */
  proposed: v.optional(v.string()),
  /** Several ranges of the file; `startLine`–`endLine` is then their span. */
  ranges: v.optional(v.array(v.object({ start: v.number(), end: v.number() }))),
});
export type SourceRef = Infer<typeof vSourceRef>;

/** A change as Write sends it: coordinates only, at full SHAs. The server fetches the patch. */
export const vDiffRef = v.object({
  owner: v.string(),
  repo: v.string(),
  baseSha: v.union(v.string(), v.null()),
  headSha: v.string(),
  /** A comparison whose head is in a fork. */
  fork: v.optional(v.union(v.object({ owner: v.string(), repo: v.string() }), v.null())),
  path: v.string(),
  /** Rows of the file's diff to show (`slicePatch`), when the post is about a section of it. */
  section: v.optional(v.union(v.object({ start: v.number(), end: v.number() }), v.null())),
});
export type DiffRef = Infer<typeof vDiffRef>;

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

/**
 * The post a quote post quotes, in compact form. `available: false` when it
 * was deleted or removed, or the viewer can't see it: the card then says
 * "This post is unavailable" and shows nothing of it.
 */
export const vQuotedPost = v.union(
  v.object({ available: v.literal(false) }),
  v.object({
    available: v.literal(true),
    _id: v.id("posts"),
    createdAt: v.number(),
    body: v.string(),
    sources: v.array(vPostSource),
    author: vPublicUser,
    isReply: v.boolean(),
  }),
);
export type QuotedPost = Infer<typeof vQuotedPost>;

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
  repostCount: v.number(),
  quoteCount: v.number(),
  /** On a thread's continuations: 1, 2, 3… */
  threadIndex: v.union(v.number(), v.null()),
  /** On a top-level post: how many continuations follow it. */
  threadCount: v.number(),
  /** A question, and the reply accepted as its answer. */
  question: v.boolean(),
  acceptedReplyId: v.union(v.id("posts"), v.null()),
  /** On a line comment: the lines of the parent's code it is about. */
  anchor: v.union(vAnchor, v.null()),
  /** Those lines, cut from the parent's stored code, to show above the reply. */
  anchorExcerpt: v.union(
    v.object({ path: v.string(), language: v.string(), startLine: v.number(), code: v.string() }),
    v.null(),
  ),
  /** On a post with code: how many line comments each range has. */
  anchorCounts: v.array(vAnchorCount),
  /** Set on a quote post. */
  quoted: v.union(vQuotedPost, v.null()),
  author: v.union(vPublicUser, v.null()),
  /** Who the author is to the repository this post is about (F47), and that repository as `owner/repo`. */
  authorRole: v.union(v.object({ role: vRepoRole, repo: v.string() }), v.null()),
  viewerReaction: v.union(vReactionKind, v.null()),
  viewerBookmarked: v.boolean(),
  viewerReposted: v.boolean(),
  /** Waiting for a moderator; only its author sees it. */
  held: v.boolean(),
  viewerIsAuthor: v.boolean(),
  /** Pinned to its author's profile. */
  pinned: v.boolean(),
  /** When the text was last edited, if it was. */
  editedAt: v.union(v.number(), v.null()),
  /** A diff post's change. */
  diff: v.union(vPostDiff, v.null()),
  /** The author's own code (F30), not from a repository. */
  original: v.union(vOriginal, v.null()),
  /** The post's images, or its one video (with its length), served from Convex storage. */
  images: v.array(v.object({ url: v.string(), durationMs: v.union(v.number(), v.null()) })),
  /** A poll's options; each count is null until the viewer has voted, the poll has closed, or for its author. */
  poll: v.union(
    v.object({
      /** Each option's text, its count, and the code it quotes, if any. */
      options: v.array(
        v.object({ text: v.string(), votes: v.union(v.number(), v.null()), source: v.union(vPostSource, v.null()) }),
      ),
      total: v.number(),
      closesAt: v.number(),
      closed: v.boolean(),
      viewerVote: v.union(v.number(), v.null()),
    }),
    v.null(),
  ),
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
    repostCount: post.repostCount ?? 0,
    quoteCount: post.quoteCount ?? 0,
  };
}

/** Trims and validates user-written text. Throws a readable error. */
export function cleanText(text: string, max: number, label: string): string {
  const trimmed = text.trim();
  if (trimmed.length === 0) throw new ConvexError(`${label} can't be empty.`);
  if (trimmed.length > max) throw new ConvexError(`${label} is longer than ${max} characters.`);
  return trimmed;
}

/**
 * A new poll as Write sends it: option texts, a duration from
 * `POLL_DURATIONS`, and optionally each option's code coordinates (or null),
 * in option order. The code is fetched by the server when publishing.
 */
export const vPollInput = v.object({
  options: v.array(v.string()),
  duration: v.number(),
  sources: v.optional(v.array(v.union(vSourceRef, v.null()))),
});
export type PollInput = Infer<typeof vPollInput>;

/** The code a new poll's options quote, in option order. */
export function pollRefs(poll: PollInput | null | undefined): SourceRef[] {
  return (poll?.sources ?? []).filter((r): r is SourceRef => r !== null);
}

/** The excerpts a published poll's options show. */
export function pollSources(post: Doc<"posts">): PostSource[] {
  return (post.poll?.options ?? []).flatMap((o) => (o.source ? [o.source] : []));
}

/**
 * Validates a new poll and returns its stored shape. Throws a readable error.
 * `fetched` holds each option's excerpt (or null), fetched from `input.sources`
 * by the publishing action; pass `"unchecked"` to validate without code, as
 * scheduling does, and null where no code may be attached.
 */
export function cleanPoll(
  input: PollInput,
  now: number,
  fetchedOrMode: (PostSource | null)[] | null | "unchecked" = null,
): NonNullable<Doc<"posts">["poll"]> {
  const fetched = fetchedOrMode === "unchecked" ? [] : fetchedOrMode;
  const options = input.options.map((o) => o.trim().replace(/\s+/g, " "));
  if (options.length < MIN_POLL_OPTIONS || options.length > MAX_POLL_OPTIONS) {
    throw new ConvexError(`A poll has ${MIN_POLL_OPTIONS} to ${MAX_POLL_OPTIONS} options.`);
  }
  for (const option of options) {
    if (option.length === 0) throw new ConvexError("A poll option can't be empty.");
    if (option.length > MAX_POLL_OPTION_CHARS) {
      throw new ConvexError(`A poll option is at most ${MAX_POLL_OPTION_CHARS} characters.`);
    }
  }
  if (new Set(options.map((o) => o.toLowerCase())).size !== options.length) {
    throw new ConvexError("Each poll option must be different.");
  }
  if (!POLL_DURATIONS.some((d) => d.ms === input.duration)) throw new ConvexError("Choose how long the poll runs.");
  const refs = input.sources ?? [];
  if (refs.length > options.length) throw new ConvexError("Each piece of code in a poll belongs to an option.");
  if (refs.some((r) => r?.proposed !== undefined)) throw new ConvexError("A poll option's code can't be a suggestion.");
  if (fetched === null && refs.some((r) => r !== null)) {
    throw new ConvexError("A poll with code has to be published with its code.");
  }
  return {
    options: options.map((text, i) => {
      const source = fetched?.[i] ?? null;
      return source ? { text, votes: 0, source } : { text, votes: 0 };
    }),
    total: 0,
    closesAt: now + input.duration,
  };
}

/** Your own code (F30) as stored, or a ConvexError saying what's wrong with it. */
export function cleanOriginal(o: OriginalCode): OriginalCode {
  const problem = originalProblem(o);
  if (problem) throw new ConvexError(problem);
  return normalizeOriginal(o);
}
