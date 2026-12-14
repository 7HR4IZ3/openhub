import { getAuthUserId } from "@convex-dev/auth/server";
import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { query } from "./_generated/server";
import { vPostView } from "./model";
import { repoNameOf, toVisibleViews } from "./visibility";
import { OWNER_POSTS, OWNER_SCAN, ownerKeyRange } from "../lib/owners";
import { isGitHubLogin } from "../lib/source";

/*
 * What OpenHub says about one GitHub owner's code (F53 6.4), for the
 * On OpenHub tab of `/repos/<owner>`.
 */

const vOwnerRepo = v.object({
  repoKey: v.string(),
  /** `owner/repo` as a post about it spells it. */
  name: v.string(),
  posts: v.number(),
});

/**
 * The owner's repositories with posts here, busiest first, and the newest
 * posts about them as the viewer may see them (blocks, mutes, held and
 * removed posts left out). Reads at most `OWNER_SCAN` posts by a `repoKey`
 * range on `posts.by_repo_kind`; `capped` says there may be more.
 */
export const discussion = query({
  args: { owner: v.string() },
  returns: v.object({ repos: v.array(vOwnerRepo), posts: v.array(vPostView), capped: v.boolean() }),
  handler: async (ctx, { owner }) => {
    if (!isGitHubLogin(owner)) return { repos: [], posts: [], capped: false };
    const { lo, hi } = ownerKeyRange(owner);
    const rows = await ctx.db
      .query("posts")
      .withIndex("by_repo_kind", (q) => q.gte("repoKey", lo).lt("repoKey", hi))
      .take(OWNER_SCAN);
    const live = rows.filter((p) => !p.isReply && !p.removedAt && !p.heldAt && p.repoKey);
    const byRepo = new Map<string, { name: string; posts: number }>();
    for (const p of live) {
      const entry = byRepo.get(p.repoKey!) ?? { name: repoNameOf(p), posts: 0 };
      entry.posts++;
      byRepo.set(p.repoKey!, entry);
    }
    const repos = [...byRepo.entries()]
      .map(([repoKey, r]) => ({ repoKey, ...r }))
      .sort((a, b) => b.posts - a.posts || a.name.localeCompare(b.name));
    const newest: Doc<"posts">[] = live.sort((a, b) => b._creationTime - a._creationTime);
    const viewerId = await getAuthUserId(ctx);
    // A few spare, since the viewer's blocks and mutes can drop some.
    const posts = await toVisibleViews(ctx, viewerId, newest.slice(0, OWNER_POSTS + 10), { tombstones: false });
    return { repos, posts: posts.slice(0, OWNER_POSTS), capped: rows.length === OWNER_SCAN };
  },
});
