import { getAuthUserId } from "@convex-dev/auth/server";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { query, type MutationCtx } from "./_generated/server";
import { pollSources, postSources, vPostView } from "./model";
import { toVisibleViews } from "./visibility";
import { rangesOf, repoKey } from "../lib/source";

/** The newest refs read for one file. */
const REFS = 200;
/** Posts listed for one file. */
const POSTS = 50;

/** Records where a post quotes code, its poll options' code included. Called by the posts trigger and the backfill. */
export async function addCodeRefs(ctx: Pick<MutationCtx, "db">, postId: Id<"posts">, post: Doc<"posts">) {
  for (const s of [...postSources(post), ...pollSources(post)]) {
    // One row per range, so the reader marks only the lines quoted.
    for (const r of rangesOf(s)) {
      await ctx.db.insert("codeRefs", {
        repoKey: repoKey(s.owner, s.repo),
        path: s.path,
        commitSha: s.commitSha,
        startLine: r.start,
        endLine: r.end,
        postId,
      });
    }
  }
}

export async function deleteCodeRefs(ctx: Pick<MutationCtx, "db">, postId: Id<"posts">) {
  const refs = await ctx.db
    .query("codeRefs")
    .withIndex("by_post", (q) => q.eq("postId", postId))
    .collect();
  for (const ref of refs) await ctx.db.delete(ref._id);
}

const vRange = v.object({ startLine: v.number(), endLine: v.number() });

/**
 * The posts that quote a file, for the reader. `marks` are the ranges quoted
 * at the commit being read, with the posts quoting each; a range quoted at
 * another commit may point at different code, so it is listed but not marked.
 * Only posts the viewer can see count.
 */
export const forFile = query({
  args: { owner: v.string(), repo: v.string(), path: v.string(), sha: v.string() },
  returns: v.object({
    marks: v.array(v.object({ startLine: v.number(), endLine: v.number(), postIds: v.array(v.id("posts")) })),
    posts: v.array(v.object({ post: vPostView, atCommit: v.boolean(), ranges: v.array(vRange) })),
  }),
  handler: async (ctx, { owner, repo, path, sha }) => {
    const refs = await ctx.db
      .query("codeRefs")
      .withIndex("by_file", (q) => q.eq("repoKey", repoKey(owner, repo)).eq("path", path))
      .order("desc")
      .take(REFS);
    const byPost = new Map<Id<"posts">, Doc<"codeRefs">[]>();
    for (const ref of refs) {
      const list = byPost.get(ref.postId);
      if (list) list.push(ref);
      else if (byPost.size < POSTS) byPost.set(ref.postId, [ref]);
    }
    const docs: Doc<"posts">[] = [];
    for (const id of byPost.keys()) {
      const post = await ctx.db.get(id);
      if (post) docs.push(post);
    }
    const viewerId = await getAuthUserId(ctx);
    const views = await toVisibleViews(ctx, viewerId, docs, { tombstones: false });

    const marks = new Map<string, { startLine: number; endLine: number; postIds: Id<"posts">[] }>();
    const posts = views.map((post) => {
      const mine = byPost.get(post._id) ?? [];
      const here = mine.filter((r) => r.commitSha === sha);
      for (const r of here) {
        const key = `${r.startLine}-${r.endLine}`;
        const mark = marks.get(key) ?? { startLine: r.startLine, endLine: r.endLine, postIds: [] };
        if (!mark.postIds.includes(post._id)) mark.postIds.push(post._id);
        marks.set(key, mark);
      }
      const ranges = (here.length > 0 ? here : mine).map((r) => ({ startLine: r.startLine, endLine: r.endLine }));
      return { post, atCommit: here.length > 0, ranges: ranges.sort((a, b) => a.startLine - b.startLine) };
    });
    return {
      marks: [...marks.values()].sort((a, b) => a.startLine - b.startLine || a.endLine - b.endLine),
      posts,
    };
  },
});
