import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import { ConvexError, v, type Infer } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { action, internalQuery, query, type QueryCtx } from "./_generated/server";
import { internalMutation, mutation } from "./functions";
import { requireUser, requireWriter, requireWriterById } from "./guards";
import { enforceLimit } from "./limits";
import { vSourceRef } from "./model";
import { fetchSources } from "./quote";
import { vCheckStatus, vPostSource, type ForkOf, type PostSource } from "./schema";
import { canSee, canSeeCollection } from "./visibility";
import { MAX_COLLECTIONS, MAX_SNIPPET_NOTE, repoKey } from "../lib/source";

/** Repositories listed in the library's filter. */
const MAX_FILTER_REPOS = 30;

/** Where a forked snippet came from, as its owner sees it. */
export const vCredit = v.union(
  v.object({ kind: v.literal("post"), postId: v.id("posts"), login: v.string() }),
  v.object({ kind: v.literal("collection"), login: v.string(), slug: v.string(), title: v.string() }),
  /** The original is deleted, removed or no longer visible to the viewer. */
  v.object({ kind: v.literal("gone"), from: v.union(v.literal("post"), v.literal("collection")) }),
);
export type Credit = Infer<typeof vCredit>;

export const vSnippetView = v.object({
  _id: v.id("snippets"),
  _creationTime: v.number(),
  source: vPostSource,
  note: v.union(v.string(), v.null()),
  credit: v.union(vCredit, v.null()),
  /** What the daily check found, when the lines are no longer the same on their branch (F29). */
  change: v.union(vCheckStatus, v.null()),
});
export type SnippetView = Infer<typeof vSnippetView>;

export async function creditOf(
  ctx: QueryCtx,
  viewerId: Id<"users"> | null,
  forkOf: ForkOf | null,
): Promise<Credit | null> {
  if (forkOf === null) return null;
  const author = await ctx.db.get(forkOf.authorId);
  if (forkOf.kind === "post") {
    const post = await ctx.db.get(forkOf.id);
    if (post === null || post.removedAt || author === null || !(await canSee(ctx, viewerId, post))) {
      return { kind: "gone", from: "post" };
    }
    return { kind: "post", postId: post._id, login: author.login };
  }
  const collection = await ctx.db.get(forkOf.collectionId);
  if (collection === null || author === null || !(await canSeeCollection(ctx, viewerId, collection))) {
    return { kind: "gone", from: "collection" };
  }
  return { kind: "collection", login: author.login, slug: collection.slug, title: collection.title };
}

async function toView(ctx: QueryCtx, viewerId: Id<"users">, s: Doc<"snippets">): Promise<SnippetView> {
  return {
    _id: s._id,
    _creationTime: s._creationTime,
    source: s.source,
    note: s.note,
    credit: await creditOf(ctx, viewerId, s.forkOf),
    change: await changeOf(ctx, s._id),
  };
}

async function checkOf(ctx: QueryCtx, snippetId: Id<"snippets">) {
  return await ctx.db
    .query("snippetChecks")
    .withIndex("by_snippet", (q) => q.eq("snippetId", snippetId))
    .unique();
}

async function changeOf(ctx: QueryCtx, snippetId: Id<"snippets">) {
  const check = await checkOf(ctx, snippetId);
  return check && check.status !== "same" ? check.status : null;
}

async function sameLines(
  ctx: QueryCtx,
  ownerId: Id<"users">,
  source: Pick<PostSource, "commitSha" | "path" | "startLine" | "endLine">,
) {
  return await ctx.db
    .query("snippets")
    .withIndex("by_owner_lines", (q) =>
      q
        .eq("ownerId", ownerId)
        .eq("source.commitSha", source.commitSha.toLowerCase())
        .eq("source.path", source.path)
        .eq("source.startLine", source.startLine)
        .eq("source.endLine", source.endLine),
    )
    .first();
}

async function ownSnippet(ctx: QueryCtx, userId: Id<"users">, snippetId: Id<"snippets">) {
  const snippet = await ctx.db.get(snippetId);
  if (snippet === null || snippet.ownerId !== userId) throw new ConvexError("That snippet doesn't exist.");
  return snippet;
}

/** Saves a copy of `source` to the person's library, or returns the one already there. */
function withoutProposal(source: PostSource): PostSource {
  if (source.proposed === undefined) return source;
  const rest = { ...source };
  delete rest.proposed;
  return rest;
}

async function insertSnippet(
  ctx: Parameters<typeof enforceLimit>[0],
  user: Doc<"users">,
  source: PostSource,
  forkOf: ForkOf | null,
): Promise<Id<"snippets">> {
  const existing = await sameLines(ctx, user._id, source);
  if (existing) return existing._id;
  await enforceLimit(ctx, user, "snippet");
  // The library keeps the repository's code, never a suggestion.
  source = withoutProposal(source);
  return await ctx.db.insert("snippets", {
    ownerId: user._id,
    source,
    repoKey: repoKey(source.owner, source.repo),
    note: null,
    forkOf,
  });
}

// ---------------------------------------------------------------- saving

export const findSame = internalQuery({
  args: { userId: v.id("users"), commitSha: v.string(), path: v.string(), startLine: v.number(), endLine: v.number() },
  returns: v.union(v.id("snippets"), v.null()),
  handler: async (ctx, { userId, ...lines }) => (await sameLines(ctx, userId, lines))?._id ?? null,
});

export const insert = internalMutation({
  args: { userId: v.id("users"), source: vPostSource },
  returns: v.id("snippets"),
  handler: async (ctx, { userId, source }) => {
    const user = await requireWriterById(ctx, userId);
    return await insertSnippet(ctx, user, source, null);
  },
});

/**
 * Saves lines from the reader. The server fetches them at the commit, like a
 * post's code; saving the same lines again returns the snippet already saved.
 */
export const save = action({
  args: { ref: vSourceRef },
  returns: v.id("snippets"),
  handler: async (ctx, { ref }): Promise<Id<"snippets">> => {
    const userId = await ctx.runQuery(internal.users.currentUserId, {});
    if (userId === null) throw new ConvexError("Sign in to save code.");
    const existing = await ctx.runQuery(internal.snippets.findSame, {
      userId,
      commitSha: ref.commitSha,
      path: ref.path,
      startLine: ref.startLine,
      endLine: ref.endLine,
    });
    if (existing) return existing;
    const [source] = await fetchSources(ctx, userId, [ref]);
    return await ctx.runMutation(internal.snippets.insert, { userId, source: source! });
  },
});

/**
 * Takes one of a post's sources into the person's library, credited to its
 * author. The code is copied as it is: it was fetched by the server and is
 * pinned to its commit. Saving from your own post is a plain save.
 */
export const fork = mutation({
  args: { postId: v.id("posts"), sourceIndex: v.number() },
  returns: v.id("snippets"),
  handler: async (ctx, { postId, sourceIndex }) => {
    const user = await requireWriter(ctx, "save code");
    const post = await ctx.db.get(postId);
    if (post === null || post.removedAt || post.heldAt || !(await canSee(ctx, user._id, post))) {
      throw new ConvexError("This post isn't available.");
    }
    const source = post.sources?.[sourceIndex];
    if (!source) throw new ConvexError("That post has no code there.");
    const forkOf =
      post.authorId === user._id ? null : { kind: "post" as const, id: postId, sourceIndex, authorId: post.authorId };
    return await insertSnippet(ctx, user, source, forkOf);
  },
});

/** Takes a snippet from a collection the viewer can see into their library, credited. */
export const forkItem = mutation({
  args: { itemId: v.id("collectionItems") },
  returns: v.id("snippets"),
  handler: async (ctx, { itemId }) => {
    const user = await requireWriter(ctx, "save code");
    const item = await ctx.db.get(itemId);
    const collection = item ? await ctx.db.get(item.collectionId) : null;
    if (item === null || collection === null || !(await canSeeCollection(ctx, user._id, collection))) {
      throw new ConvexError("That collection isn't available.");
    }
    if (item.item.kind !== "snippet") throw new ConvexError("Save a post's code from the post's menu.");
    const original = await ctx.db.get(item.item.id);
    if (original === null) throw new ConvexError("That snippet is gone.");
    const forkOf =
      collection.ownerId === user._id
        ? null
        : { kind: "snippet" as const, id: original._id, collectionId: collection._id, authorId: collection.ownerId };
    return await insertSnippet(ctx, user, original.source, forkOf);
  },
});

// ---------------------------------------------------------------- editing

export const setNote = mutation({
  args: { snippetId: v.id("snippets"), note: v.union(v.string(), v.null()) },
  returns: v.null(),
  handler: async (ctx, { snippetId, note }) => {
    const user = await requireUser(ctx, "edit snippets");
    await ownSnippet(ctx, user._id, snippetId);
    const text = note?.trim() ?? "";
    if (text.length > MAX_SNIPPET_NOTE) {
      throw new ConvexError(`Notes can be at most ${MAX_SNIPPET_NOTE.toLocaleString("en-US")} characters.`);
    }
    await ctx.db.patch(snippetId, { note: text.length > 0 ? text : null });
    return null;
  },
});

export const ownSource = internalQuery({
  args: { userId: v.id("users"), snippetId: v.id("snippets") },
  returns: vPostSource,
  handler: async (ctx, { userId, snippetId }) => (await ownSnippet(ctx, userId, snippetId)).source,
});

export const replaceSource = internalMutation({
  args: { userId: v.id("users"), snippetId: v.id("snippets"), source: vPostSource },
  returns: v.null(),
  handler: async (ctx, { userId, snippetId, source }) => {
    await requireWriterById(ctx, userId);
    await ownSnippet(ctx, userId, snippetId);
    const clash = await sameLines(ctx, userId, source);
    if (clash && clash._id !== snippetId) throw new ConvexError("You already saved those lines.");
    await ctx.db.patch(snippetId, { source: withoutProposal(source) });
    // New lines: the next daily check starts again from them.
    const check = await checkOf(ctx, snippetId);
    if (check) await ctx.db.delete(check._id);
    return null;
  },
});

/** Widens or narrows a snippet, fetching the lines again at the same commit. */
export const reslice = action({
  args: { snippetId: v.id("snippets"), startLine: v.number(), endLine: v.number() },
  returns: v.null(),
  handler: async (ctx, { snippetId, startLine, endLine }): Promise<null> => {
    const userId = await ctx.runQuery(internal.users.currentUserId, {});
    if (userId === null) throw new ConvexError("Sign in to edit snippets.");
    const old = await ctx.runQuery(internal.snippets.ownSource, { userId, snippetId });
    if (old.startLine === startLine && old.endLine === endLine && !old.ranges) return null;
    const [source] = await fetchSources(ctx, userId, [
      { owner: old.owner, repo: old.repo, commitSha: old.commitSha, ref: old.ref, path: old.path, startLine, endLine },
    ]);
    await ctx.runMutation(internal.snippets.replaceSource, { userId, snippetId, source: source! });
    return null;
  },
});

export const remove = mutation({
  args: { snippetId: v.id("snippets") },
  returns: v.null(),
  handler: async (ctx, { snippetId }) => {
    const user = await requireUser(ctx, "delete snippets");
    await ownSnippet(ctx, user._id, snippetId);
    await ctx.db.delete(snippetId);
    const check = await checkOf(ctx, snippetId);
    if (check) await ctx.db.delete(check._id);
    // It leaves every collection it was in: at most one item per collection.
    const items = await ctx.db
      .query("collectionItems")
      .withIndex("by_item", (q) => q.eq("item.id", snippetId))
      .take(MAX_COLLECTIONS);
    for (const item of items) await ctx.db.delete(item._id);
    return null;
  },
});

// ---------------------------------------------------------------- reading

/** The viewer's library, newest first, optionally from one repository. */
export const list = query({
  args: { repoKey: v.union(v.string(), v.null()), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(vSnippetView),
  handler: async (ctx, { repoKey: key, paginationOpts }) => {
    const user = await requireUser(ctx, "see your library");
    const q = key
      ? ctx.db.query("snippets").withIndex("by_owner_repo", (q) => q.eq("ownerId", user._id).eq("repoKey", key))
      : ctx.db.query("snippets").withIndex("by_owner", (q) => q.eq("ownerId", user._id));
    const page = await q.order("desc").paginate(paginationOpts);
    const views: SnippetView[] = [];
    for (const s of page.page) views.push(await toView(ctx, user._id, s));
    return { ...page, page: views };
  },
});

/** The repositories in the viewer's library, for its filter: one index step each. */
export const repos = query({
  args: {},
  returns: v.array(v.object({ repoKey: v.string(), owner: v.string(), repo: v.string() })),
  handler: async (ctx) => {
    const user = await requireUser(ctx, "see your library");
    const out: { repoKey: string; owner: string; repo: string }[] = [];
    let after: string | null = null;
    while (out.length < MAX_FILTER_REPOS) {
      const last: string | null = after;
      const next: Doc<"snippets"> | null = await ctx.db
        .query("snippets")
        .withIndex("by_owner_repo", (q) =>
          last === null ? q.eq("ownerId", user._id) : q.eq("ownerId", user._id).gt("repoKey", last),
        )
        .first();
      if (next === null) break;
      out.push({ repoKey: next.repoKey, owner: next.source.owner, repo: next.source.repo });
      after = next.repoKey;
    }
    return out;
  },
});
