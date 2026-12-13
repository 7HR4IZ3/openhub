import { ConvexError, v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { mutation } from "./functions";
import { requireWriter } from "./guards";
import { enforceLimit } from "./limits";
import { vModTarget, vReportReason, type ModTarget, type ReportReason } from "./schema";
import { canSee, canSeeCollection } from "./visibility";

export const MAX_REPORT_NOTE_CHARS = 500;

/**
 * Opens a report on `target`. The first open report on a target leads its
 * group in the moderation queue.
 */
export async function insertReport(
  ctx: MutationCtx,
  report: { reporterId: Id<"users"> | null; target: ModTarget; reason: ReportReason; note: string | null },
): Promise<Id<"reports">> {
  const open = await ctx.db
    .query("reports")
    .withIndex("by_target", (q) => q.eq("target.id", report.target.id).eq("status", "open"))
    .first();
  return await ctx.db.insert("reports", {
    ...report,
    status: "open",
    lead: open === null,
    resolution: null,
    resolvedBy: null,
    resolvedAt: null,
  });
}

/**
 * Reports a post, a person or a collection to the moderators, with a reason and an
 * optional note. One open report per reporter and target: reporting again
 * before it is resolved changes nothing.
 */
export const create = mutation({
  args: { target: vModTarget, reason: vReportReason, note: v.union(v.string(), v.null()) },
  returns: v.null(),
  handler: async (ctx, { target, reason, note }) => {
    const me = await requireWriter(ctx, "report");
    if (target.kind === "post") {
      const post = await ctx.db.get(target.id);
      if (post === null || post.removedAt || !(await canSee(ctx, me._id, post))) {
        throw new ConvexError("This post isn't available.");
      }
      if (post.authorId === me._id) throw new ConvexError("You can't report your own post.");
    } else if (target.kind === "collection") {
      const collection = await ctx.db.get(target.id);
      if (collection === null || !(await canSeeCollection(ctx, me._id, collection))) {
        throw new ConvexError("That collection isn't available.");
      }
      if (collection.ownerId === me._id) throw new ConvexError("You can't report your own collection.");
    } else {
      if (target.id === me._id) throw new ConvexError("You can't report yourself.");
      if ((await ctx.db.get(target.id)) === null) throw new ConvexError("That account doesn't exist.");
    }
    const text = note?.trim() ?? "";
    if (text.length > MAX_REPORT_NOTE_CHARS) {
      throw new ConvexError(`Keep the note under ${MAX_REPORT_NOTE_CHARS} characters.`);
    }
    const mine = await ctx.db
      .query("reports")
      .withIndex("by_reporter_target", (q) =>
        q.eq("reporterId", me._id).eq("target.id", target.id).eq("status", "open"),
      )
      .first();
    if (mine) return null;
    await enforceLimit(ctx, me, "report");
    await insertReport(ctx, { reporterId: me._id, target, reason, note: text || null });
    return null;
  },
});
