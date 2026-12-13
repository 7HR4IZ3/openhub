import { getAuthUserId } from "@convex-dev/auth/server";
import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import { v } from "convex/values";
import { query } from "./_generated/server";
import { toPublicUser, vPostView, vPublicUser } from "./model";
import { blockedPair, toVisibleViews } from "./visibility";
import { MAX_SEARCH_CHARS } from "../lib/source";

/** People returned for one search. */
const PEOPLE = 20;

function clean(q: string): string {
  return q.trim().replace(/\s+/g, " ").slice(0, MAX_SEARCH_CHARS);
}

/**
 * Posts and replies matching `q`, most relevant first. Results pass the
 * usual visibility rules, so a page can hold fewer than asked.
 */
export const posts = query({
  args: { q: v.string(), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(vPostView),
  handler: async (ctx, { q, paginationOpts }) => {
    const text = clean(q);
    if (!text) return { page: [], isDone: true, continueCursor: "" };
    const viewerId = await getAuthUserId(ctx);
    const page = await ctx.db
      .query("posts")
      .withSearchIndex("search_text", (s) => s.search("searchText", text))
      .paginate(paginationOpts);
    const live = page.page.filter((p) => !p.removedAt && !p.heldAt);
    return { ...page, page: await toVisibleViews(ctx, viewerId, live, { tombstones: false }) };
  },
});

/** People whose login or name matches `q`, leaving out suspended accounts and blocks. */
export const people = query({
  args: { q: v.string() },
  returns: v.array(vPublicUser),
  handler: async (ctx, { q }) => {
    const text = clean(q).replace(/^@/, "");
    if (!text) return [];
    const viewerId = await getAuthUserId(ctx);
    const found = await ctx.db
      .query("users")
      .withSearchIndex("search_text", (s) => s.search("searchText", text))
      .take(PEOPLE * 2);
    const out = [];
    for (const user of found) {
      if (user.suspendedAt) continue;
      if (viewerId !== null && (await blockedPair(ctx, viewerId, user._id))) continue;
      out.push(toPublicUser(user));
      if (out.length === PEOPLE) break;
    }
    return out;
  },
});
