import { getAuthUserId } from "@convex-dev/auth/server";
import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { action, query, type MutationCtx } from "./_generated/server";
import { internalMutation, mutation } from "./functions";
import { requireUser, requireWriter, requireWriterById } from "./guards";
import { enforceLimit, isNewAccount } from "./limits";
import { fetchSources } from "./quote";
import { insertReport } from "./reports";
import { cleanText, emptyReactionCounts, MAX_POST_CHARS, vPostView, vSourceRef, type SourceRef } from "./model";
import { vPostSource, type PostSource } from "./schema";
import { canSee, toVisibleViews } from "./visibility";
import {
  countLinks,
  MAX_POST_CODE_CHARS,
  MAX_POST_LINES,
  MAX_POST_SOURCES,
  repoKey,
  totalLines,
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
    return { ...page, page: await toVisibleViews(ctx, viewerId, page.page, THREAD) };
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
  /** Set to publish a quote post. */
  quoteOfId: Id<"posts"> | null;
};

/** A new account's post with more links than this waits for a moderator. */
export const MAX_LINKS_NEW_ACCOUNT = 3;

/** Optional so pages loaded before quotes existed can still post. */
const vQuoteOfArg = v.optional(v.union(v.id("posts"), v.null()));

async function insertPost(ctx: MutationCtx, author: Doc<"users">, input: NewPost): Promise<Id<"posts">> {
  const body = cleanText(input.body, MAX_POST_CHARS, input.replyToId ? "Reply" : "Post");
  let rootId: Id<"posts"> | null = null;
  if (input.replyToId) {
    const parent = await ctx.db.get(input.replyToId);
    if (parent === null || parent.removedAt || !(await canSee(ctx, author._id, parent))) {
      throw new ConvexError("That post isn't available to reply to.");
    }
    rootId = parent.rootId ?? parent._id;
  }
  if (input.quoteOfId) {
    if (input.replyToId) throw new ConvexError("A reply can't quote another post.");
    const quoted = await ctx.db.get(input.quoteOfId);
    if (quoted === null || quoted.removedAt || !(await canSee(ctx, author._id, quoted))) {
      throw new ConvexError("That post isn't available to quote.");
    }
  }
  await enforceLimit(ctx, author, "post");
  const first = input.sources[0];
  const links = countLinks(body);
  const held = isNewAccount(author) && links > MAX_LINKS_NEW_ACCOUNT;
  const postId = await ctx.db.insert("posts", {
    authorId: author._id,
    body,
    repoKey: first ? repoKey(first.owner, first.repo) : null,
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
  });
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

export const createText = mutation({
  args: { body: v.string(), quoteOfId: vQuoteOfArg },
  returns: v.id("posts"),
  handler: async (ctx, { body, quoteOfId = null }) => {
    const author = await requireWriter(ctx, "post");
    return await insertPost(ctx, author, { body, sources: [], replyToId: null, quoteOfId });
  },
});

/** A text reply. Replies with code go through `publishWithSource`. */
export const reply = mutation({
  args: { postId: v.id("posts"), body: v.string() },
  returns: v.id("posts"),
  handler: async (ctx, { postId, body }) => {
    const author = await requireWriter(ctx, "reply");
    return await insertPost(ctx, author, { body, sources: [], replyToId: postId, quoteOfId: null });
  },
});

export const insertSourcePost = internalMutation({
  args: {
    authorId: v.id("users"),
    body: v.string(),
    sources: v.array(vPostSource),
    replyToId: v.union(v.id("posts"), v.null()),
    quoteOfId: v.union(v.id("posts"), v.null()),
  },
  returns: v.id("posts"),
  handler: async (ctx, { authorId, body, sources, replyToId, quoteOfId }) => {
    const author = await requireWriterById(ctx, authorId);
    return await insertPost(ctx, author, { body, sources, replyToId, quoteOfId });
  },
});

/** Throws unless `refs` fit in one post: how many, and how many lines in total. */
function checkPostRefs(refs: SourceRef[]): void {
  if (refs.length === 0) throw new ConvexError("Add some code to post.");
  if (refs.length > MAX_POST_SOURCES) throw new ConvexError(`A post can quote at most ${MAX_POST_SOURCES} pieces of code.`);
  if (totalLines(refs) > MAX_POST_LINES) {
    throw new ConvexError(`A post can quote at most ${MAX_POST_LINES} lines in total.`);
  }
}

/** Throws unless the fetched code fits in one post. */
function checkPostCode(sources: PostSource[]): void {
  if (sources.reduce((n, s) => n + s.code.length, 0) > MAX_POST_CODE_CHARS) {
    throw new ConvexError("That's too much code for one post. Quote fewer lines.");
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
  },
  returns: v.id("posts"),
  handler: async (ctx, args): Promise<Id<"posts">> => {
    const userId = await ctx.runQuery(internal.users.currentUserId, {});
    if (userId === null) throw new ConvexError("Sign in to post.");
    cleanText(args.body, MAX_POST_CHARS, "Post");
    checkPostRefs(args.sources);
    const sources = await fetchSources(ctx, userId, args.sources);
    checkPostCode(sources);
    return await ctx.runMutation(internal.posts.insertSourcePost, {
      authorId: userId,
      body: args.body,
      replyToId: args.replyToId,
      quoteOfId: args.quoteOfId,
      sources,
    });
  },
});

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
        removedAt: Date.now(),
        removedReason: "author",
      });
    }
    return null;
  },
});

const CHILD_BATCH = 200;

/** Removes a deleted post's reactions, bookmarks, reposts and feed items (and any v2 likes or comments) in batches. */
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
    const groups = [reactions, bookmarks, reposts, feedItems, likes, comments];
    for (const row of groups.flat()) await ctx.db.delete(row._id);
    if (groups.some((rows) => rows.length === CHILD_BATCH)) {
      await ctx.scheduler.runAfter(0, internal.posts.deleteChildren, { postId });
    }
    return null;
  },
});
