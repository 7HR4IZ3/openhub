import { ConvexError, v } from "convex/values";
import { query } from "./_generated/server";
import { getAuthUserId } from "@convex-dev/auth/server";
import { mutation } from "./functions";
import { requireUser } from "./guards";
import { MAX_POST_CHARS } from "./model";
import { MAX_COMPOSE_PARTS, MAX_DRAFTS } from "../lib/source";

const MAX_SEARCH_CHARS = 4000;

const vDraft = v.object({
  _id: v.id("drafts"),
  bodies: v.array(v.string()),
  search: v.string(),
  context: v.string(),
  updatedAt: v.number(),
});

/**
 * Saves Write's open draft: creates one, or updates the viewer's own. A
 * new draft past `MAX_DRAFTS` deletes the oldest. Returns its id.
 */
export const save = mutation({
  args: {
    draftId: v.union(v.id("drafts"), v.null()),
    bodies: v.array(v.string()),
    search: v.string(),
    context: v.string(),
  },
  returns: v.id("drafts"),
  handler: async (ctx, { draftId, bodies, search, context }) => {
    const user = await requireUser(ctx, "save drafts");
    if (bodies.length === 0 || bodies.length > MAX_COMPOSE_PARTS) throw new ConvexError("That draft is too long.");
    if (bodies.some((b) => b.length > MAX_POST_CHARS) || search.length + context.length > MAX_SEARCH_CHARS) {
      throw new ConvexError("That draft is too long.");
    }
    const fields = { bodies, search, context, updatedAt: Date.now() };
    if (draftId) {
      const draft = await ctx.db.get(draftId);
      // A draft deleted in another tab is saved again as a new one.
      if (draft && draft.userId !== user._id) throw new ConvexError("That draft isn't yours.");
      if (draft) {
        await ctx.db.patch(draftId, fields);
        return draftId;
      }
    }
    const existing = await ctx.db
      .query("drafts")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .order("asc")
      .take(MAX_DRAFTS + 1);
    for (const old of existing.slice(0, Math.max(0, existing.length - MAX_DRAFTS + 1))) await ctx.db.delete(old._id);
    return await ctx.db.insert("drafts", { userId: user._id, ...fields });
  },
});

/** The viewer's drafts, newest first. */
export const list = query({
  args: {},
  returns: v.array(vDraft),
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) return [];
    const drafts = await ctx.db
      .query("drafts")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .order("desc")
      .take(MAX_DRAFTS);
    return drafts.map(({ _id, bodies, search, context, updatedAt }) => ({ _id, bodies, search, context, updatedAt }));
  },
});

export const remove = mutation({
  args: { draftId: v.id("drafts") },
  returns: v.null(),
  handler: async (ctx, { draftId }) => {
    const user = await requireUser(ctx, "delete drafts");
    const draft = await ctx.db.get(draftId);
    if (draft && draft.userId === user._id) await ctx.db.delete(draftId);
    return null;
  },
});
