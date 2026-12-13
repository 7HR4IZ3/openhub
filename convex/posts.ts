import { getAuthUserId } from "@convex-dev/auth/server";
import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  action,
  env,
  internalMutation,
  mutation,
  query,
  type MutationCtx,
} from "./_generated/server";
import { cleanText, MAX_POST_CHARS, toPostView, vPostView } from "./model";
import { vSource } from "./schema";
import {
  isFullSha,
  isSafeRepoPath,
  isValidRepoPart,
  languageFromPath,
  MAX_SNIPPET_CHARS,
  MAX_SNIPPET_LINES,
  repoKey,
  sliceLines,
} from "../lib/source";

const vPage = paginationResultValidator(vPostView);

// ---------------------------------------------------------------- reads

export const feed = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: vPage,
  handler: async (ctx, { paginationOpts }) => {
    const viewerId = await getAuthUserId(ctx);
    const page = await ctx.db.query("posts").order("desc").paginate(paginationOpts);
    return { ...page, page: await Promise.all(page.page.map((p) => toPostView(ctx, p, viewerId))) };
  },
});

export const byRepo = query({
  args: { owner: v.string(), repo: v.string(), paginationOpts: paginationOptsValidator },
  returns: vPage,
  handler: async (ctx, { owner, repo, paginationOpts }) => {
    const viewerId = await getAuthUserId(ctx);
    const page = await ctx.db
      .query("posts")
      .withIndex("by_repo", (q) => q.eq("repoKey", repoKey(owner, repo)))
      .order("desc")
      .paginate(paginationOpts);
    return { ...page, page: await Promise.all(page.page.map((p) => toPostView(ctx, p, viewerId))) };
  },
});

export const byAuthor = query({
  args: { authorId: v.id("users"), paginationOpts: paginationOptsValidator },
  returns: vPage,
  handler: async (ctx, { authorId, paginationOpts }) => {
    const viewerId = await getAuthUserId(ctx);
    const page = await ctx.db
      .query("posts")
      .withIndex("by_author", (q) => q.eq("authorId", authorId))
      .order("desc")
      .paginate(paginationOpts);
    return { ...page, page: await Promise.all(page.page.map((p) => toPostView(ctx, p, viewerId))) };
  },
});

export const get = query({
  args: { postId: v.string() },
  returns: v.union(vPostView, v.null()),
  handler: async (ctx, { postId }) => {
    const id = ctx.db.normalizeId("posts", postId);
    if (id === null) return null;
    const post = await ctx.db.get(id);
    if (post === null) return null;
    return await toPostView(ctx, post, await getAuthUserId(ctx));
  },
});

// ---------------------------------------------------------------- writes

const RATE_WINDOW_MS = 60_000;
const RATE_MAX_POSTS = 5;

async function insertPost(
  ctx: MutationCtx,
  authorId: Id<"users">,
  body: string,
  source: typeof vSource.type | null,
): Promise<Id<"posts">> {
  const recent = await ctx.db
    .query("posts")
    .withIndex("by_author", (q) => q.eq("authorId", authorId))
    .order("desc")
    .take(RATE_MAX_POSTS);
  const cutoff = Date.now() - RATE_WINDOW_MS;
  if (recent.length === RATE_MAX_POSTS && recent.every((p) => p._creationTime > cutoff)) {
    throw new ConvexError("You're posting quickly. Wait a minute and try again.");
  }
  return await ctx.db.insert("posts", {
    authorId,
    body: cleanText(body, MAX_POST_CHARS, "Post"),
    source,
    repoKey: source ? repoKey(source.owner, source.repo) : null,
    likeCount: 0,
    commentCount: 0,
  });
}

export const createText = mutation({
  args: { body: v.string() },
  returns: v.id("posts"),
  handler: async (ctx, { body }) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) throw new ConvexError("Sign in to post.");
    return await insertPost(ctx, userId, body, null);
  },
});

export const insertSourcePost = internalMutation({
  args: { authorId: v.id("users"), body: v.string(), source: vSource },
  returns: v.id("posts"),
  handler: async (ctx, { authorId, body, source }) => {
    return await insertPost(ctx, authorId, body, source);
  },
});

const MAX_FILE_BYTES = 2_000_000;

/**
 * Publishes a post about a line range of a public GitHub file. The code is
 * fetched here, at the exact commit, so a post can never misquote its source
 * and private code can never be published (raw.githubusercontent.com only
 * serves public repositories without credentials).
 */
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
  },
  returns: v.id("posts"),
  handler: async (ctx, args): Promise<Id<"posts">> => {
    const userId = await ctx.runQuery(internal.users.currentUserId, {});
    if (userId === null) throw new ConvexError("Sign in to post.");
    cleanText(args.body, MAX_POST_CHARS, "Post");

    const { owner, repo, commitSha, path, startLine, endLine } = args;
    if (!isValidRepoPart(owner) || !isValidRepoPart(repo)) throw new ConvexError("Invalid repository.");
    if (!isFullSha(commitSha)) throw new ConvexError("Code must be pinned to a full commit SHA.");
    if (!isSafeRepoPath(path)) throw new ConvexError("Invalid file path.");
    if (!Number.isInteger(startLine) || !Number.isInteger(endLine) || startLine < 1 || endLine < startLine) {
      throw new ConvexError("Invalid line range.");
    }
    if (endLine - startLine + 1 > MAX_SNIPPET_LINES) {
      throw new ConvexError(`Select at most ${MAX_SNIPPET_LINES} lines.`);
    }

    const encodedPath = path.split("/").map(encodeURIComponent).join("/");
    const raw = await fetch(
      `https://raw.githubusercontent.com/${owner}/${repo}/${commitSha}/${encodedPath}`,
    );
    if (raw.status === 404) {
      throw new ConvexError("That file isn't available. Only public repositories can be quoted.");
    }
    if (!raw.ok) throw new ConvexError("GitHub didn't return the file. Try again shortly.");
    const declared = Number(raw.headers.get("content-length") ?? "0");
    if (declared > MAX_FILE_BYTES) throw new ConvexError("That file is too large to quote.");
    const text = await raw.text();
    if (text.length > MAX_FILE_BYTES || text.includes("\u0000")) {
      throw new ConvexError("That file can't be quoted.");
    }
    const code = sliceLines(text, { start: startLine, end: endLine });
    if (code === null) throw new ConvexError("Those lines don't exist at this commit.");
    if (code.length > MAX_SNIPPET_CHARS) throw new ConvexError("That selection is too long to quote.");

    const meta = await fetchRepoMeta(owner, repo);
    if (meta?.private) throw new ConvexError("Only public repositories can be quoted.");

    return await ctx.runMutation(internal.posts.insertSourcePost, {
      authorId: userId,
      body: args.body,
      source: {
        provider: "github",
        owner: meta?.owner ?? owner,
        repo: meta?.repo ?? repo,
        commitSha: commitSha.toLowerCase(),
        ref: args.ref && args.ref.length <= 200 ? args.ref : null,
        path,
        startLine,
        endLine,
        language: languageFromPath(path),
        code,
        license: meta?.license ?? null,
      },
    });
  },
});

async function fetchRepoMeta(
  owner: string,
  repo: string,
): Promise<{ owner: string; repo: string; private: boolean; license: string | null } | null> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "openhub",
  };
  if (env.GITHUB_API_TOKEN) headers.Authorization = `Bearer ${env.GITHUB_API_TOKEN}`;
  try {
    const res = await fetch(`https://api.github.com/repos/${owner}/${repo}`, { headers });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      name: string;
      owner: { login: string };
      private: boolean;
      license: { spdx_id: string | null } | null;
    };
    const spdx = data.license?.spdx_id;
    return {
      owner: data.owner.login,
      repo: data.name,
      private: data.private,
      license: spdx && spdx !== "NOASSERTION" ? spdx : null,
    };
  } catch {
    // Metadata is a nicety; the raw fetch already proved the file is public.
    return null;
  }
}

export const remove = mutation({
  args: { postId: v.id("posts") },
  returns: v.null(),
  handler: async (ctx, { postId }) => {
    const userId = await getAuthUserId(ctx);
    const post = await ctx.db.get(postId);
    if (post === null) return null;
    if (userId === null || post.authorId !== userId) throw new ConvexError("You can only delete your own posts.");
    await ctx.db.delete(postId);
    await ctx.scheduler.runAfter(0, internal.posts.deleteChildren, { postId });
    return null;
  },
});

const CHILD_BATCH = 200;

/** Removes a deleted post's likes and comments in batches. */
export const deleteChildren = internalMutation({
  args: { postId: v.id("posts") },
  returns: v.null(),
  handler: async (ctx, { postId }) => {
    const likes = await ctx.db
      .query("likes")
      .withIndex("by_post_user", (q) => q.eq("postId", postId))
      .take(CHILD_BATCH);
    const comments = await ctx.db
      .query("comments")
      .withIndex("by_post", (q) => q.eq("postId", postId))
      .take(CHILD_BATCH);
    for (const row of [...likes, ...comments]) await ctx.db.delete(row._id);
    if (likes.length === CHILD_BATCH || comments.length === CHILD_BATCH) {
      await ctx.scheduler.runAfter(0, internal.posts.deleteChildren, { postId });
    }
    return null;
  },
});
