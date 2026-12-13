import { getAuthUserId } from "@convex-dev/auth/server";
import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { action, query, type ActionCtx, type MutationCtx } from "./_generated/server";
import { internalMutation, mutation } from "./functions";
import { assertActive, requireUser, requireWriter, requireWriterById } from "./guards";
import { notify } from "./notify";
import { enforceLimit, isNewAccount } from "./limits";
import { fetchDiff, fetchSources } from "./quote";
import { insertReport } from "./reports";
import { checkImages, deletePostImages, markUsed } from "./media";
import {
  cleanOriginal,
  cleanPoll,
  cleanText,
  emptyReactionCounts,
  MAX_POST_CHARS,
  pollRefs,
  postCounts,
  postSources,
  vPostView,
  vDiffRef,
  vPollInput,
  vSourceRef,
  type DiffRef,
  type PollInput,
  type SourceRef,
} from "./model";
import {
  vAnchor,
  vOriginal,
  vPostDiff,
  vPostImage,
  vPostSource,
  type Anchor,
  type PostDiff,
  type PostImage,
  type PostSource,
} from "./schema";
import { engagement } from "./ranking";
import { blockedPair, canSee, toVisibleViews } from "./visibility";
import {
  countLinks,
  EDIT_WINDOW_MS,
  MAX_EDITS,
  MAX_POST_CODE_CHARS,
  MAX_POST_LINES,
  MAX_POST_SOURCES,
  MAX_SNIPPET_LINES,
  postSearchText,
  rangesOf,
  repoKey,
  totalLines,
  type OriginalCode,
} from "../lib/source";

const vPage = paginationResultValidator(vPostView);

/**
 * Top-level posts are `isReply: false`. Until the v3 migration has run, v2
 * posts have no `isReply`, and `undefined` sorts before `false` in an index,
 * so `lte(false)` reads both. After the migration it equals `eq(false)`.
 */
const LIST = { tombstones: false };
const THREAD = { tombstones: true };
/** The global feed is a Home feed: the viewer's mutes apply. */
const FEED = { tombstones: false, feed: true };

// ---------------------------------------------------------------- reads

/** The global feed: top-level posts, newest first. */
export const feed = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: vPage,
  handler: async (ctx, { paginationOpts }) => {
    const viewerId = await getAuthUserId(ctx);
    const page = await ctx.db
      .query("posts")
      .withIndex("by_top_level", (q) => q.lte("isReply", false))
      .order("desc")
      .paginate(paginationOpts);
    return { ...page, page: await toVisibleViews(ctx, viewerId, page.page, FEED) };
  },
});

export const byRepo = query({
  args: { owner: v.string(), repo: v.string(), paginationOpts: paginationOptsValidator },
  returns: vPage,
  handler: async (ctx, { owner, repo, paginationOpts }) => {
    const viewerId = await getAuthUserId(ctx);
    const page = await ctx.db
      .query("posts")
      .withIndex("by_repo_kind", (q) => q.eq("repoKey", repoKey(owner, repo)).lte("isReply", false))
      .order("desc")
      .paginate(paginationOpts);
    return { ...page, page: await toVisibleViews(ctx, viewerId, page.page, LIST) };
  },
});

/** Recent top-level posts read for a repository's Top tab. */
const TOP_SCAN = 200;
/** Posts the Top tab shows. */
const TOP_POSTS = 30;

/**
 * A repository's best posts: of its last 200 top-level posts, the 30 with
 * the most engagement (`ranking.engagement`, no freshness decay), newer
 * first on ties.
 */
export const topByRepo = query({
  args: { owner: v.string(), repo: v.string() },
  returns: v.array(vPostView),
  handler: async (ctx, { owner, repo }) => {
    const viewerId = await getAuthUserId(ctx);
    const recent = await ctx.db
      .query("posts")
      .withIndex("by_repo_kind", (q) => q.eq("repoKey", repoKey(owner, repo)).eq("isReply", false))
      .order("desc")
      .take(TOP_SCAN);
    const ranked = recent
      .filter((p) => !p.removedAt && !p.heldAt)
      .map((p) => {
        const c = postCounts(p);
        const value = engagement({
          reactions: c.reactionTotal,
          replies: c.replyCount,
          reposts: c.repostCount,
          quotes: c.quoteCount,
          bookmarks: p.bookmarkCount ?? 0,
        });
        return { p, value };
      })
      .sort((a, b) => b.value - a.value || b.p._creationTime - a.p._creationTime);
    // A few spare, since the viewer's blocks and mutes can drop some.
    const views = await toVisibleViews(
      ctx,
      viewerId,
      ranked.slice(0, TOP_POSTS + 10).map((r) => r.p),
      LIST,
    );
    return views.slice(0, TOP_POSTS);
  },
});

/** A repository's questions, newest first. */
export const questionsByRepo = query({
  args: { owner: v.string(), repo: v.string(), paginationOpts: paginationOptsValidator },
  returns: vPage,
  handler: async (ctx, { owner, repo, paginationOpts }) => {
    const viewerId = await getAuthUserId(ctx);
    const page = await ctx.db
      .query("posts")
      .withIndex("by_repo_post_kind", (q) => q.eq("repoKey", repoKey(owner, repo)).eq("kind", "question"))
      .order("desc")
      .paginate(paginationOpts);
    return { ...page, page: await toVisibleViews(ctx, viewerId, page.page, LIST) };
  },
});

/** A person's replies, newest first, for their profile's Replies tab. */
export const repliesByAuthor = query({
  args: { authorId: v.id("users"), paginationOpts: paginationOptsValidator },
  returns: vPage,
  handler: async (ctx, { authorId, paginationOpts }) => {
    const viewerId = await getAuthUserId(ctx);
    const page = await ctx.db
      .query("posts")
      .withIndex("by_author_kind", (q) => q.eq("authorId", authorId).eq("isReply", true))
      .order("desc")
      .paginate(paginationOpts);
    return { ...page, page: await toVisibleViews(ctx, viewerId, page.page, LIST) };
  },
});

export const byAuthor = query({
  args: { authorId: v.id("users"), paginationOpts: paginationOptsValidator },
  returns: vPage,
  handler: async (ctx, { authorId, paginationOpts }) => {
    const viewerId = await getAuthUserId(ctx);
    const page = await ctx.db
      .query("posts")
      .withIndex("by_author_kind", (q) => q.eq("authorId", authorId).lte("isReply", false))
      .order("desc")
      .paginate(paginationOpts);
    return { ...page, page: await toVisibleViews(ctx, viewerId, page.page, LIST) };
  },
});

/**
 * The posts a person loved, newest reaction first: their profile's Likes
 * tab. Private unless they made it public (`users.likesPublic`): others then
 * get nothing. Each post still passes the viewer's own visibility rules, and
 * nothing is listed across a block, or for a suspended account but to itself.
 */
export const liked = query({
  args: { userId: v.id("users"), paginationOpts: paginationOptsValidator },
  returns: vPage,
  handler: async (ctx, { userId, paginationOpts }) => {
    const viewerId = await getAuthUserId(ctx);
    const user = await ctx.db.get(userId);
    const hidden =
      user === null ||
      (viewerId !== userId &&
        (user.likesPublic !== true ||
          !!user.suspendedAt ||
          (viewerId !== null && (await blockedPair(ctx, viewerId, userId)))));
    if (hidden) return { page: [], isDone: true, continueCursor: "" };
    const page = await ctx.db
      .query("reactions")
      .withIndex("by_user_kind", (q) => q.eq("userId", userId).eq("kind", "like"))
      .order("desc")
      .paginate(paginationOpts);
    const posts = (await Promise.all(page.page.map((r) => ctx.db.get(r.postId)))).filter(
      (p): p is Doc<"posts"> => p !== null,
    );
    return { ...page, page: await toVisibleViews(ctx, viewerId, posts, LIST) };
  },
});

/** One post, or its tombstone if it was removed but still has replies. */
export const get = query({
  args: { postId: v.string() },
  returns: v.union(vPostView, v.null()),
  handler: async (ctx, { postId }) => {
    const id = ctx.db.normalizeId("posts", postId);
    const post = id === null ? null : await ctx.db.get(id);
    if (post === null) return null;
    const [view] = await toVisibleViews(ctx, await getAuthUserId(ctx), [post], THREAD);
    return view ?? null;
  },
});

/** Direct replies to a post, oldest first. */
export const replies = query({
  args: { postId: v.id("posts"), paginationOpts: paginationOptsValidator },
  returns: vPage,
  handler: async (ctx, { postId, paginationOpts }) => {
    const viewerId = await getAuthUserId(ctx);
    const page = await ctx.db
      .query("posts")
      .withIndex("by_reply_to", (q) => q.eq("replyToId", postId))
      .order("asc")
      .paginate(paginationOpts);
    // A thread's first continuation is shown with the thread, not among the replies.
    const replies = page.page.filter((p) => p.threadIndex !== 1);
    return { ...page, page: await toVisibleViews(ctx, viewerId, replies, THREAD) };
  },
});

/** A thread's continuations, in order, after its top-level post. */
export const thread = query({
  args: { postId: v.id("posts") },
  returns: v.array(vPostView),
  handler: async (ctx, { postId }) => {
    const viewerId = await getAuthUserId(ctx);
    const parts = await ctx.db
      .query("posts")
      .withIndex("by_root_thread", (q) => q.eq("rootId", postId).gt("threadIndex", 0))
      .take(MAX_THREAD_POSTS);
    return await toVisibleViews(ctx, viewerId, parts, THREAD);
  },
});

/** Posts that quote a post, newest first. */
export const quotes = query({
  args: { postId: v.id("posts"), paginationOpts: paginationOptsValidator },
  returns: vPage,
  handler: async (ctx, { postId, paginationOpts }) => {
    const viewerId = await getAuthUserId(ctx);
    const page = await ctx.db
      .query("posts")
      .withIndex("by_quote_of", (q) => q.eq("quoteOfId", postId))
      .order("desc")
      .paginate(paginationOpts);
    return { ...page, page: await toVisibleViews(ctx, viewerId, page.page, LIST) };
  },
});

const MAX_ANCESTORS = 5;

/**
 * The posts above a reply, oldest first: up to five, plus whether more sit
 * above them. Empty for a top-level post.
 */
export const ancestors = query({
  args: { postId: v.id("posts") },
  returns: v.object({ posts: v.array(vPostView), more: v.boolean() }),
  handler: async (ctx, { postId }) => {
    const viewerId = await getAuthUserId(ctx);
    const chain: Doc<"posts">[] = [];
    let current = await ctx.db.get(postId);
    while (current?.replyToId && chain.length < MAX_ANCESTORS) {
      const parent: Doc<"posts"> | null = await ctx.db.get(current.replyToId);
      if (parent === null) break;
      chain.unshift(parent);
      current = parent;
    }
    const more = !!current?.replyToId && chain.length === MAX_ANCESTORS;
    return { posts: await toVisibleViews(ctx, viewerId, chain, THREAD), more };
  },
});

// ---------------------------------------------------------------- writes

type NewPost = {
  body: string;
  sources: PostSource[];
  replyToId: Id<"posts"> | null;
  /** On a reply: the lines of the parent's code it is about. */
  anchor?: Anchor | null;
  /** Publish a top-level post as a question. */
  question?: boolean;
  /** Set to publish a quote post. */
  quoteOfId: Id<"posts"> | null;
  /** A top-level post can carry a poll. */
  poll?: PollInput | null;
  /** Each poll option's excerpt or null, fetched from `poll.sources` by the publishing action. */
  pollSources?: (PostSource | null)[] | null;
  /** A diff post's change, fetched by the server. */
  diff?: PostDiff | null;
  /** The author's own code (F30). */
  original?: OriginalCode | null;
  /** Images, checked against the author's uploads. */
  images?: PostImage[];
};

/** A thread's top-level post and its continuations, together. */
export const MAX_THREAD_POSTS = 25;
/** How many posts `publishThread` publishes at once. */
export const MAX_THREAD_PUBLISH = 10;

/** A new account's post with more links than this waits for a moderator. */
export const MAX_LINKS_NEW_ACCOUNT = 3;

/** Optional so pages loaded before quotes existed can still post. */
const vQuoteOfArg = v.optional(v.union(v.id("posts"), v.null()));

/**
 * A reply continues its author's thread when they wrote the post it answers
 * and that post is the thread's top-level post (with no continuations yet)
 * or its last continuation. Returns the continuation's number, or null.
 */
async function continuation(ctx: MutationCtx, authorId: Id<"users">, parent: Doc<"posts">): Promise<number | null> {
  if (parent.authorId !== authorId) return null;
  const root = parent.rootId ? await ctx.db.get(parent.rootId) : parent;
  if (root === null || root.authorId !== authorId) return null;
  const last = root.threadCount ?? 0;
  const isLast = parent._id === root._id ? last === 0 : parent.threadIndex === last;
  if (!isLast) return null;
  if (last + 1 >= MAX_THREAD_POSTS) throw new ConvexError(`A thread can have at most ${MAX_THREAD_POSTS} posts.`);
  return last + 1;
}

/** Throws unless `anchor` names lines inside one of `parent`'s excerpts. */
function checkAnchor(parent: Doc<"posts">, anchor: Anchor): void {
  const source = postSources(parent)[anchor.sourceIndex];
  if (!source) throw new ConvexError("That code isn't in the post.");
  const { startLine, endLine } = anchor;
  if (!Number.isInteger(startLine) || !Number.isInteger(endLine) || startLine > endLine) {
    throw new ConvexError("Invalid line range.");
  }
  if (!rangesOf(source).some((r) => startLine >= r.start && endLine <= r.end)) {
    throw new ConvexError("Those lines aren't in the post's code.");
  }
  if (endLine - startLine + 1 > MAX_SNIPPET_LINES) throw new ConvexError(`Select at most ${MAX_SNIPPET_LINES} lines.`);
}

async function insertPost(ctx: MutationCtx, author: Doc<"users">, input: NewPost): Promise<Id<"posts">> {
  const body = cleanText(input.body, MAX_POST_CHARS, input.replyToId ? "Reply" : "Post");
  let rootId: Id<"posts"> | null = null;
  let threadIndex: number | null = null;
  if (input.replyToId) {
    const parent = await ctx.db.get(input.replyToId);
    if (parent === null || parent.removedAt || !(await canSee(ctx, author._id, parent))) {
      throw new ConvexError("That post isn't available to reply to.");
    }
    rootId = parent.rootId ?? parent._id;
    threadIndex = await continuation(ctx, author._id, parent);
    if (input.anchor) checkAnchor(parent, input.anchor);
  } else if (input.anchor) {
    throw new ConvexError("Only a reply can be about specific lines.");
  }
  if (input.question && input.replyToId) throw new ConvexError("A reply can't be a question.");
  // A thread's later parts are posts too, so they can carry a poll; other replies can't.
  if (input.poll && (input.question || (input.replyToId && threadIndex === null))) {
    throw new ConvexError("Only a post or a part of your own thread can have a poll.");
  }
  const poll = input.poll ? cleanPoll(input.poll, Date.now(), input.pollSources ?? null) : null;
  const optionSources = poll ? poll.options.flatMap((o) => (o.source ? [o.source] : [])) : [];
  if (input.diff && input.sources.length > 0) throw new ConvexError("A post can have code or a change, not both.");
  const original = input.original ? cleanOriginal(input.original) : null;
  if (original && (input.sources.length > 0 || input.diff || optionSources.length > 0)) {
    throw new ConvexError("A post can have your own code or a repository's, not both.");
  }
  if (input.images?.length && poll) throw new ConvexError("A post can have a poll or images, not both.");
  const images = input.images?.length ? await checkImages(ctx, author, input.images) : null;
  if (input.quoteOfId) {
    if (input.replyToId) throw new ConvexError("A reply can't quote another post.");
    const quoted = await ctx.db.get(input.quoteOfId);
    if (quoted === null || quoted.removedAt || !(await canSee(ctx, author._id, quoted))) {
      throw new ConvexError("That post isn't available to quote.");
    }
  }
  await enforceLimit(ctx, author, "post");
  // A poll whose options quote code is filed under the first option's repository.
  const first = input.sources[0] ?? optionSources[0];
  const links = countLinks(body);
  const held = isNewAccount(author) && links > MAX_LINKS_NEW_ACCOUNT;
  const postId = await ctx.db.insert("posts", {
    authorId: author._id,
    body,
    repoKey: first ? repoKey(first.owner, first.repo) : input.diff ? repoKey(input.diff.owner, input.diff.repo) : null,
    isReply: input.replyToId !== null,
    replyToId: input.replyToId,
    rootId,
    quoteOfId: input.quoteOfId,
    sources: input.sources,
    reactionCounts: emptyReactionCounts(),
    reactionTotal: 0,
    replyCount: 0,
    repostCount: 0,
    quoteCount: 0,
    bookmarkCount: 0,
    removedAt: null,
    removedReason: null,
    heldAt: held ? Date.now() : null,
    searchText: postSearchText(
      original?.title ? `${body}\n${original.title}` : body,
      input.diff ? [...input.sources, input.diff] : [...input.sources, ...optionSources],
    ),
    ...(threadIndex === null ? {} : { threadIndex }),
    ...(input.anchor ? { anchor: input.anchor } : {}),
    ...(input.question ? { kind: "question" as const } : {}),
    ...(poll ? { poll } : {}),
    ...(input.diff ? { diff: input.diff } : {}),
    ...(original ? { original } : {}),
    ...(images ? { images: images.images } : {}),
  });
  if (images) await markUsed(ctx, images.uploads, postId);
  if (poll) await ctx.scheduler.runAt(poll.closesAt, internal.polls.close, { postId });
  if (held) {
    await insertReport(ctx, {
      reporterId: null,
      target: { kind: "post", id: postId },
      reason: "spam",
      note: `Held automatically: a new account's post with ${links} links.`,
    });
  }
  return postId;
}

/** Optional so pages loaded before questions existed can still post. */
const vQuestionArg = v.optional(v.boolean());

/** Optional so pages loaded before polls existed can still post. */
const vPollArg = v.optional(v.union(vPollInput, v.null()));

/** Optional so pages loaded before images existed can still post. */
const vImagesArg = v.optional(v.array(vPostImage));

export const createText = mutation({
  args: { body: v.string(), quoteOfId: vQuoteOfArg, question: vQuestionArg, poll: vPollArg, images: vImagesArg },
  returns: v.id("posts"),
  handler: async (ctx, { body, quoteOfId = null, question = false, poll = null, images = [] }) => {
    const author = await requireWriter(ctx, "post");
    return await insertPost(ctx, author, { body, sources: [], replyToId: null, quoteOfId, question, poll, images });
  },
});

/** A text reply, optionally about lines of the post's code. Replies with code go through `publish`. */
export const reply = mutation({
  args: {
    postId: v.id("posts"),
    body: v.string(),
    anchor: v.optional(v.union(vAnchor, v.null())),
    images: vImagesArg,
  },
  returns: v.id("posts"),
  handler: async (ctx, { postId, body, anchor = null, images = [] }) => {
    const author = await requireWriter(ctx, "reply");
    return await insertPost(ctx, author, { body, sources: [], replyToId: postId, quoteOfId: null, anchor, images });
  },
});

/** The replies about one range of a post's code, oldest first. */
export const repliesAt = query({
  args: { postId: v.id("posts"), anchor: vAnchor, paginationOpts: paginationOptsValidator },
  returns: vPage,
  handler: async (ctx, { postId, anchor, paginationOpts }) => {
    const viewerId = await getAuthUserId(ctx);
    const page = await ctx.db
      .query("posts")
      .withIndex("by_anchor", (q) =>
        q
          .eq("replyToId", postId)
          .eq("anchor.sourceIndex", anchor.sourceIndex)
          .eq("anchor.startLine", anchor.startLine)
          .eq("anchor.endLine", anchor.endLine),
      )
      .order("asc")
      .paginate(paginationOpts);
    return { ...page, page: await toVisibleViews(ctx, viewerId, page.page, THREAD) };
  },
});

export const insertSourcePost = internalMutation({
  args: {
    authorId: v.id("users"),
    body: v.string(),
    sources: v.array(vPostSource),
    replyToId: v.union(v.id("posts"), v.null()),
    quoteOfId: v.union(v.id("posts"), v.null()),
    question: vQuestionArg,
    poll: vPollArg,
    /** Each poll option's excerpt or null, fetched by `publishAs`. */
    pollSources: v.optional(v.union(v.array(v.union(vPostSource, v.null())), v.null())),
    diff: v.optional(v.union(vPostDiff, v.null())),
    original: v.optional(v.union(vOriginal, v.null())),
    images: vImagesArg,
  },
  returns: v.id("posts"),
  handler: async (
    ctx,
    {
      authorId,
      body,
      sources,
      replyToId,
      quoteOfId,
      question = false,
      poll = null,
      pollSources = null,
      diff = null,
      original = null,
      images = [],
    },
  ) => {
    const author = await requireWriterById(ctx, authorId);
    return await insertPost(ctx, author, {
      original,
      body,
      sources,
      replyToId,
      quoteOfId,
      question,
      poll,
      pollSources,
      diff,
      images,
    });
  },
});

/** Throws unless `refs` fit in one post: how many, and how many lines in total. */
export function checkPostRefs(refs: SourceRef[], label = "A post"): void {
  if (refs.length === 0) throw new ConvexError("Add some code to post.");
  if (refs.length > MAX_POST_SOURCES) {
    throw new ConvexError(`${label} can quote at most ${MAX_POST_SOURCES} pieces of code.`);
  }
  if (totalLines(refs) > MAX_POST_LINES) {
    throw new ConvexError(`${label} can quote at most ${MAX_POST_LINES} lines in total.`);
  }
}

/**
 * Checks one post's (or thread part's) code before anything is fetched:
 * its text, its poll, its code and its poll options' code within the
 * post's limits, and code or a change, not both. Returns every ref to
 * fetch, the post's own first, then its options' in order.
 */
export function checkPartRefs(part: ThreadPart, label: string): SourceRef[] {
  cleanText(part.body, MAX_POST_CHARS, label);
  if (part.poll) cleanPoll(part.poll, Date.now(), "unchecked");
  if (part.poll && part.images?.length) throw new ConvexError(`${label} can have a poll or images, not both.`);
  const refs = [...part.sources, ...pollRefs(part.poll)];
  if (part.diff && refs.length > 0) throw new ConvexError(`${label} can have code or a change, not both.`);
  if (part.original) {
    cleanOriginal(part.original);
    if (refs.length > 0 || part.diff)
      throw new ConvexError(`${label} can have your own code or a repository's, not both.`);
  }
  if (refs.length > 0) checkPostRefs(refs, label);
  return refs;
}

/** Throws unless the fetched code fits in one post. */
function checkPostCode(sources: PostSource[], label?: string): void {
  if (sources.reduce((n, s) => n + s.code.length, 0) > MAX_POST_CODE_CHARS) {
    throw new ConvexError(`That's too much code for ${label ? label.toLowerCase() : "one post"}. Quote fewer lines.`);
  }
}

/**
 * Publishes a post about one or more line ranges of public GitHub files.
 * The code is fetched by `fetchSources`, at each exact commit, so a post can
 * never misquote its source and private code can never be published. If any
 * range fails, nothing is published.
 */
export const publish = action({
  args: {
    body: v.string(),
    sources: v.array(vSourceRef),
    replyToId: v.union(v.id("posts"), v.null()),
    quoteOfId: v.union(v.id("posts"), v.null()),
    question: vQuestionArg,
    poll: vPollArg,
    /** A diff post: one file's change, fetched by the server. */
    diff: v.optional(v.union(vDiffRef, v.null())),
    /** Your own code (F30), instead of a repository's. */
    original: v.optional(v.union(vOriginal, v.null())),
    images: vImagesArg,
  },
  returns: v.id("posts"),
  handler: async (ctx, args): Promise<Id<"posts">> => {
    const userId = await ctx.runQuery(internal.users.currentUserId, {});
    if (userId === null) throw new ConvexError("Sign in to post.");
    // A poll's options can carry the code instead of the post.
    if (!args.diff && !args.original) checkPostRefs([...args.sources, ...pollRefs(args.poll)]);
    return await publishAs(ctx, userId, args);
  },
});

/**
 * Publishes a post as `userId`: fetches its code (if any) at each commit,
 * then inserts it, checking suspension and limits. Shared by `publish` and
 * scheduled posts.
 */
export async function publishAs(
  ctx: ActionCtx,
  userId: Id<"users">,
  args: {
    body: string;
    sources: SourceRef[];
    replyToId: Id<"posts"> | null;
    quoteOfId: Id<"posts"> | null;
    question?: boolean;
    poll?: PollInput | null;
    diff?: DiffRef | null;
    original?: OriginalCode | null;
    images?: PostImage[];
  },
): Promise<Id<"posts">> {
  cleanText(args.body, MAX_POST_CHARS, "Post");
  const original = args.original ? cleanOriginal(args.original) : null;
  if (args.poll) cleanPoll(args.poll, Date.now(), "unchecked");
  // A poll's options quote code alongside the post's own, within the same limits.
  const optionRefs = pollRefs(args.poll);
  const refs = [...args.sources, ...optionRefs];
  if (args.diff && refs.length > 0) throw new ConvexError("A post can have code or a change, not both.");
  if (original && (refs.length > 0 || args.diff)) {
    throw new ConvexError("A post can have your own code or a repository's, not both.");
  }
  if (refs.length > 0) checkPostRefs(refs);
  const fetched = refs.length > 0 ? await fetchSources(ctx, userId, refs) : [];
  checkPostCode(fetched);
  const sources = fetched.slice(0, args.sources.length);
  let next = args.sources.length;
  const pollSources = args.poll?.sources ? args.poll.sources.map((r) => (r ? fetched[next++]! : null)) : null;
  const diff = args.diff ? await fetchDiff(ctx, userId, args.diff) : null;
  return await ctx.runMutation(internal.posts.insertSourcePost, {
    authorId: userId,
    body: args.body,
    replyToId: args.replyToId,
    quoteOfId: args.quoteOfId,
    question: args.question ?? false,
    poll: args.poll ?? null,
    pollSources,
    diff,
    original,
    sources,
    images: args.images ?? [],
  });
}

/** One part of a thread as `insertThread` takes it: code, change and poll code already fetched. */
const vFetchedPart = v.object({
  body: v.string(),
  sources: v.array(vPostSource),
  diff: v.optional(v.union(vPostDiff, v.null())),
  original: v.optional(v.union(vOriginal, v.null())),
  poll: vPollArg,
  pollSources: v.optional(v.union(v.array(v.union(vPostSource, v.null())), v.null())),
  images: vImagesArg,
});

export const insertThread = internalMutation({
  args: {
    authorId: v.id("users"),
    parts: v.array(vFetchedPart),
    quoteOfId: v.union(v.id("posts"), v.null()),
    question: vQuestionArg,
  },
  returns: v.id("posts"),
  handler: async (ctx, { authorId, parts, quoteOfId, question = false }) => {
    const author = await requireWriterById(ctx, authorId);
    let rootId: Id<"posts"> | null = null;
    let previous: Id<"posts"> | null = null;
    for (const [i, part] of parts.entries()) {
      // Each post spends the post limit, so a thread can't get round it.
      const id: Id<"posts"> = await insertPost(ctx, author, {
        body: part.body,
        sources: part.sources,
        replyToId: previous,
        quoteOfId: i === 0 ? quoteOfId : null,
        question: i === 0 && question,
        poll: part.poll ?? null,
        pollSources: part.pollSources ?? null,
        diff: part.diff ?? null,
        original: part.original ?? null,
        images: part.images ?? [],
      });
      rootId ??= id;
      previous = id;
    }
    if (rootId === null) throw new ConvexError("A thread needs at least one post.");
    return rootId;
  },
});

/**
 * One part of a thread as Write sends it. Each part is a post of its own:
 * code, a change, a poll (with code per option) or images. The new fields
 * are optional so pages loaded before them can still publish.
 */
export const vThreadPart = v.object({
  body: v.string(),
  sources: v.array(vSourceRef),
  diff: v.optional(v.union(vDiffRef, v.null())),
  original: v.optional(v.union(vOriginal, v.null())),
  poll: vPollArg,
  images: vImagesArg,
});
export type ThreadPart = {
  body: string;
  sources: SourceRef[];
  diff?: DiffRef | null;
  original?: OriginalCode | null;
  poll?: PollInput | null;
  images?: PostImage[];
};

/**
 * Publishes a thread: a post and its continuations, each replying to the one
 * before. Every part's code and change is fetched first and the posts are
 * inserted in one transaction, so a thread is published completely or not
 * at all.
 */
export const publishThread = action({
  args: {
    parts: v.array(vThreadPart),
    quoteOfId: v.union(v.id("posts"), v.null()),
    /** The first part asks a question. */
    question: vQuestionArg,
  },
  returns: v.id("posts"),
  handler: async (ctx, { parts, quoteOfId, question = false }): Promise<Id<"posts">> => {
    const userId = await ctx.runQuery(internal.users.currentUserId, {});
    if (userId === null) throw new ConvexError("Sign in to post.");
    return await publishThreadAs(ctx, userId, { parts, quoteOfId, question });
  },
});

/** Publishes a thread as `userId`, all or nothing. Shared by `publishThread` and scheduled posts. */
export async function publishThreadAs(
  ctx: ActionCtx,
  userId: Id<"users">,
  { parts, quoteOfId, question }: { parts: ThreadPart[]; quoteOfId: Id<"posts"> | null; question: boolean },
): Promise<Id<"posts">> {
  if (parts.length === 0) throw new ConvexError("A thread needs at least one post.");
  if (parts.length > MAX_THREAD_PUBLISH) {
    throw new ConvexError(`Post at most ${MAX_THREAD_PUBLISH} parts of a thread at once.`);
  }
  // Each part is checked like a post of its own before anything is fetched.
  const refsOf = parts.map((part, i) => checkPartRefs(part, `Part ${i + 1}`));
  const fetched = await fetchSources(ctx, userId, refsOf.flat());
  let at = 0;
  const withCode = parts.map((part, i) => {
    const all = fetched.slice(at, at + refsOf[i]!.length);
    at += refsOf[i]!.length;
    checkPostCode(all, `Part ${i + 1}`);
    const sources = all.slice(0, part.sources.length);
    let next = part.sources.length;
    const pollSources = part.poll?.sources ? part.poll.sources.map((r) => (r ? all[next++]! : null)) : null;
    return {
      body: part.body,
      sources,
      poll: part.poll ?? null,
      pollSources,
      images: part.images ?? [],
      original: part.original ? cleanOriginal(part.original) : null,
    };
  });
  const diffs = await Promise.all(parts.map((part) => (part.diff ? fetchDiff(ctx, userId, part.diff) : null)));
  return await ctx.runMutation(internal.posts.insertThread, {
    authorId: userId,
    parts: withCode.map((part, i) => ({ ...part, diff: diffs[i] ?? null })),
    quoteOfId,
    question,
  });
}

/** One range, as pages loaded before `publish` existed send it. */
export const publishWithSource = action({
  args: {
    body: v.string(),
    owner: v.string(),
    repo: v.string(),
    commitSha: v.string(),
    ref: v.union(v.string(), v.null()),
    path: v.string(),
    startLine: v.number(),
    endLine: v.number(),
    /** Set to publish this as a reply to another post. */
    replyToId: v.union(v.id("posts"), v.null()),
    /** Set to publish this as a quote of another post. */
    quoteOfId: vQuoteOfArg,
  },
  returns: v.id("posts"),
  handler: async (ctx, args): Promise<Id<"posts">> => {
    const userId = await ctx.runQuery(internal.users.currentUserId, {});
    if (userId === null) throw new ConvexError("Sign in to post.");
    cleanText(args.body, MAX_POST_CHARS, "Post");
    const { owner, repo, commitSha, ref, path, startLine, endLine } = args;
    const [source] = await fetchSources(ctx, userId, [{ owner, repo, commitSha, ref, path, startLine, endLine }]);
    return await ctx.runMutation(internal.posts.insertSourcePost, {
      authorId: userId,
      body: args.body,
      replyToId: args.replyToId,
      quoteOfId: args.quoteOfId ?? null,
      sources: [source!],
    });
  },
});

/**
 * Accepts a reply as the answer to your question, or (with `replyId: null`)
 * takes the acceptance back. Accepting another reply replaces it. The
 * reply's author is told once.
 */
export const acceptAnswer = mutation({
  args: { postId: v.id("posts"), replyId: v.union(v.id("posts"), v.null()) },
  returns: v.null(),
  handler: async (ctx, { postId, replyId }) => {
    const user = await requireUser(ctx, "accept an answer");
    const question = await ctx.db.get(postId);
    if (question === null || question.removedAt || question.kind !== "question") {
      throw new ConvexError("That isn't a question.");
    }
    if (question.authorId !== user._id) throw new ConvexError("Only the person who asked can accept an answer.");
    if (replyId === null) {
      // Taking an acceptance back is allowed even while suspended.
      await ctx.db.patch(postId, { acceptedReplyId: null });
      return null;
    }
    assertActive(user);
    const reply = await ctx.db.get(replyId);
    if (reply === null || reply.replyToId !== postId || reply.removedAt || reply.heldAt) {
      throw new ConvexError("That reply isn't available.");
    }
    if (reply.authorId === user._id) throw new ConvexError("You can't accept your own reply.");
    if (!(await canSee(ctx, user._id, reply))) throw new ConvexError("That reply isn't available.");
    if (question.acceptedReplyId === replyId) return null;
    await ctx.db.patch(postId, { acceptedReplyId: replyId });
    // One notification per reply, however often it is accepted again.
    const groupKey = `answer:${replyId}`;
    const sent = await ctx.db
      .query("notifications")
      .withIndex("by_user_group", (q) => q.eq("userId", reply.authorId).eq("groupKey", groupKey))
      .first();
    if (sent === null)
      await notify(ctx, { userId: reply.authorId, actorId: user._id, kind: "answer", postId: replyId });
    return null;
  },
});

/**
 * Deletes your own post. A post that has replies becomes a tombstone so its
 * thread keeps its shape; the triggers delete the tombstone once its last
 * reply is gone.
 */
export const remove = mutation({
  args: { postId: v.id("posts") },
  returns: v.null(),
  handler: async (ctx, { postId }) => {
    // Suspended people may still delete their own posts.
    const user = await requireUser(ctx, "delete posts");
    const post = await ctx.db.get(postId);
    if (post === null || post.removedAt) return null;
    if (post.authorId !== user._id) throw new ConvexError("You can only delete your own posts.");
    const reply = await ctx.db
      .query("posts")
      .withIndex("by_reply_to", (q) => q.eq("replyToId", postId))
      .first();
    if (reply === null) {
      await ctx.db.delete(postId);
    } else {
      await ctx.db.patch(postId, {
        body: "",
        sources: [],
        source: undefined,
        images: undefined,
        removedAt: Date.now(),
        removedReason: "author",
      });
      // The author took the post down: its images (at most four) go now, not when the last reply does.
      await deletePostImages(ctx, postId);
    }
    return null;
  },
});

/**
 * Edits your own post's text, within 10 minutes of posting and at most five
 * times. Code, quotes and replies never change. The earlier text is kept in
 * `edits`; people mentioned for the first time are notified (by the trigger).
 */
export const edit = mutation({
  args: { postId: v.id("posts"), body: v.string() },
  returns: v.null(),
  handler: async (ctx, { postId, body: raw }) => {
    const user = await requireWriter(ctx, "edit posts");
    const post = await ctx.db.get(postId);
    if (post === null || post.removedAt) throw new ConvexError("That post isn't available.");
    if (post.authorId !== user._id) throw new ConvexError("You can only edit your own posts.");
    const createdAt = post.createdAt ?? post._creationTime;
    if (Date.now() - createdAt > EDIT_WINDOW_MS) throw new ConvexError("Posts can only be edited for 10 minutes.");
    const edits = post.edits ?? [];
    if (edits.length >= MAX_EDITS) throw new ConvexError(`A post can be edited ${MAX_EDITS} times.`);
    const body = cleanText(raw, MAX_POST_CHARS, post.isReply ? "Reply" : "Post");
    if (body === post.body) return null;
    if (isNewAccount(user) && countLinks(body) > MAX_LINKS_NEW_ACCOUNT) {
      throw new ConvexError(`New accounts can include at most ${MAX_LINKS_NEW_ACCOUNT} links.`);
    }
    const now = Date.now();
    await ctx.db.patch(postId, {
      body,
      editedAt: now,
      edits: [...edits, { body: post.body, at: post.editedAt ?? createdAt }],
      searchText: postSearchText(body, postSources(post)),
    });
    return null;
  },
});

/** A post's earlier texts, oldest first, for its page. */
export const edits = query({
  args: { postId: v.id("posts") },
  returns: v.array(v.object({ body: v.string(), at: v.number() })),
  handler: async (ctx, { postId }) => {
    const post = await ctx.db.get(postId);
    if (post === null || post.removedAt) return [];
    if (!(await canSee(ctx, await getAuthUserId(ctx), post))) return [];
    return post.edits ?? [];
  },
});

const CHILD_BATCH = 200;

/** Removes a deleted post's reactions, bookmarks, reposts, poll votes and feed items (and any v2 likes or comments) in batches. */
export const deleteChildren = internalMutation({
  args: { postId: v.id("posts") },
  returns: v.null(),
  handler: async (ctx, { postId }) => {
    const reactions = await ctx.db
      .query("reactions")
      .withIndex("by_post_user", (q) => q.eq("postId", postId))
      .take(CHILD_BATCH);
    const likes = await ctx.db
      .query("likes")
      .withIndex("by_post_user", (q) => q.eq("postId", postId))
      .take(CHILD_BATCH);
    const comments = await ctx.db
      .query("comments")
      .withIndex("by_post", (q) => q.eq("postId", postId))
      .take(CHILD_BATCH);
    const bookmarks = await ctx.db
      .query("bookmarks")
      .withIndex("by_post", (q) => q.eq("postId", postId))
      .take(CHILD_BATCH);
    const reposts = await ctx.db
      .query("reposts")
      .withIndex("by_post", (q) => q.eq("postId", postId))
      .take(CHILD_BATCH);
    const feedItems = await ctx.db
      .query("feedItems")
      .withIndex("by_post_reason_actor", (q) => q.eq("postId", postId))
      .take(CHILD_BATCH);
    const votes = await ctx.db
      .query("pollVotes")
      .withIndex("by_post_user", (q) => q.eq("postId", postId))
      .take(CHILD_BATCH);
    const groups = [reactions, bookmarks, reposts, feedItems, likes, comments, votes];
    for (const row of groups.flat()) await ctx.db.delete(row._id);
    const moreImages = await deletePostImages(ctx, postId);
    if (moreImages || groups.some((rows) => rows.length === CHILD_BATCH)) {
      await ctx.scheduler.runAfter(0, internal.posts.deleteChildren, { postId });
    }
    return null;
  },
});
