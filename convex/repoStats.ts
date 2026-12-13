import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { pollSources, postSources } from "./model";
import { repoKey } from "../lib/source";

/**
 * The repository hub's counters (F39): `fileStats` (posts per quoted file)
 * and `repoPeople` (posts per person per repository). The posts trigger
 * calls `countPost` when a post starts or stops counting; the migrations
 * recount from scratch, which is safe to repeat.
 */

type Db = Pick<MutationCtx, "db">;

/** Whether a post counts: neither held nor removed. */
export function counts(post: Doc<"posts">): boolean {
  return !post.heldAt && !post.removedAt;
}

/** The files a post quotes, each once: `repoKey` and path. */
export function postFiles(post: Doc<"posts">): { repoKey: string; path: string }[] {
  const seen = new Map<string, { repoKey: string; path: string }>();
  for (const s of [...postSources(post), ...pollSources(post)]) {
    const key = repoKey(s.owner, s.repo);
    seen.set(`${key}\u0000${s.path}`, { repoKey: key, path: s.path });
  }
  return [...seen.values()];
}

async function addFile(ctx: Db, key: string, path: string, by: 1 | -1) {
  const row = await ctx.db
    .query("fileStats")
    .withIndex("by_file", (q) => q.eq("repoKey", key).eq("path", path))
    .unique();
  const next = (row?.posts ?? 0) + by;
  if (row && next <= 0) await ctx.db.delete(row._id);
  else if (row) await ctx.db.patch(row._id, { posts: next });
  else if (next > 0) await ctx.db.insert("fileStats", { repoKey: key, path, posts: next });
}

async function addPerson(ctx: Db, key: string, userId: Id<"users">, at: number, by: 1 | -1) {
  const row = await ctx.db
    .query("repoPeople")
    .withIndex("by_pair", (q) => q.eq("repoKey", key).eq("userId", userId))
    .unique();
  const next = (row?.posts ?? 0) + by;
  if (row && next <= 0) await ctx.db.delete(row._id);
  else if (row) await ctx.db.patch(row._id, { posts: next, lastAt: Math.max(row.lastAt, at) });
  else if (next > 0) await ctx.db.insert("repoPeople", { repoKey: key, userId, posts: next, lastAt: at });
}

/** Adds a post to the counters (`by` 1) or takes it away (-1). */
export async function countPost(ctx: Db, post: Doc<"posts">, by: 1 | -1) {
  for (const f of postFiles(post)) await addFile(ctx, f.repoKey, f.path, by);
  if (post.repoKey) await addPerson(ctx, post.repoKey, post.authorId, post.createdAt ?? post._creationTime, by);
}

/** Most refs read when recounting one file. */
const RECOUNT_REFS = 4000;
/** Most posts read when recounting one repository's people. */
const RECOUNT_POSTS = 8000;

/** Sets a file's count from its `codeRefs`: distinct posts that count. */
export async function recountFile(ctx: Db, key: string, path: string) {
  const refs = await ctx.db
    .query("codeRefs")
    .withIndex("by_file", (q) => q.eq("repoKey", key).eq("path", path))
    .take(RECOUNT_REFS);
  const postIds = new Set(refs.map((r) => r.postId));
  let n = 0;
  for (const id of postIds) {
    const post = await ctx.db.get(id);
    if (post && counts(post)) n += 1;
  }
  const row = await ctx.db
    .query("fileStats")
    .withIndex("by_file", (q) => q.eq("repoKey", key).eq("path", path))
    .unique();
  if (n === 0) {
    if (row) await ctx.db.delete(row._id);
  } else if (row) {
    if (row.posts !== n) await ctx.db.patch(row._id, { posts: n });
  } else {
    await ctx.db.insert("fileStats", { repoKey: key, path, posts: n });
  }
}

/** Sets a repository's people from its posts and replies that count. */
export async function recountPeople(ctx: Db, key: string) {
  const posts = await ctx.db
    .query("posts")
    .withIndex("by_repo_kind", (q) => q.eq("repoKey", key))
    .take(RECOUNT_POSTS);
  const per = new Map<Id<"users">, { posts: number; lastAt: number }>();
  for (const p of posts) {
    if (!counts(p)) continue;
    const at = p.createdAt ?? p._creationTime;
    const cur = per.get(p.authorId) ?? { posts: 0, lastAt: 0 };
    per.set(p.authorId, { posts: cur.posts + 1, lastAt: Math.max(cur.lastAt, at) });
  }
  const rows = await ctx.db
    .query("repoPeople")
    .withIndex("by_repo_posts", (q) => q.eq("repoKey", key))
    .collect();
  for (const row of rows) {
    const want = per.get(row.userId);
    if (!want) await ctx.db.delete(row._id);
    else if (row.posts !== want.posts || row.lastAt !== want.lastAt) await ctx.db.patch(row._id, want);
    per.delete(row.userId);
  }
  for (const [userId, want] of per) await ctx.db.insert("repoPeople", { repoKey: key, userId, ...want });
}
