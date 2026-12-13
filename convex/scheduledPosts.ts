import { getAuthUserId } from "@convex-dev/auth/server";
import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction, internalQuery, query } from "./_generated/server";
import { internalMutation, mutation } from "./functions";
import { requireWriter } from "./guards";
import { checkDiffRef, checkRef } from "./quote";
import { vDiffRef, vPollInput, vSourceRef } from "./model";
import { vOriginal } from "./schema";
import { checkPartRefs, MAX_THREAD_PUBLISH, publishAs, publishThreadAs } from "./posts";
import { MAX_SCHEDULE_MS, MAX_SCHEDULED, MIN_SCHEDULE_MS } from "../lib/source";

/** A part as scheduled: images can't be scheduled (unused uploads are cleared daily). */
const vPart = v.object({
  body: v.string(),
  sources: v.array(vSourceRef),
  diff: v.optional(vDiffRef),
  original: v.optional(vOriginal),
  poll: v.optional(vPollInput),
});

const vScheduled = v.object({
  _id: v.id("scheduledPosts"),
  parts: v.array(vPart),
  quoteOfId: v.union(v.id("posts"), v.null()),
  question: v.boolean(),
  poll: v.union(vPollInput, v.null()),
  runAt: v.number(),
  status: v.union(v.literal("pending"), v.literal("failed")),
  error: v.union(v.string(), v.null()),
});

/**
 * Schedules a post or thread. Its text and code coordinates are checked now;
 * the code is fetched, and limits and suspension checked, when it runs.
 */
export const create = mutation({
  args: {
    parts: v.array(vPart),
    quoteOfId: v.union(v.id("posts"), v.null()),
    question: v.boolean(),
    poll: v.union(vPollInput, v.null()),
    runAt: v.number(),
  },
  returns: v.id("scheduledPosts"),
  handler: async (ctx, args) => {
    const user = await requireWriter(ctx, "schedule posts");
    const now = Date.now();
    if (args.runAt < now + MIN_SCHEDULE_MS - 60_000 || args.runAt > now + MAX_SCHEDULE_MS) {
      throw new ConvexError("Schedule a post from 5 minutes to 30 days ahead.");
    }
    if (args.parts.length === 0 || args.parts.length > MAX_THREAD_PUBLISH) {
      throw new ConvexError(`A thread can have at most ${MAX_THREAD_PUBLISH} posts.`);
    }
    // Older pages send the single post's poll beside its parts.
    if (args.poll && args.parts.length > 1) throw new ConvexError("Put a thread's polls on its parts.");
    // Each part is checked as it will be published; its code is fetched when it runs.
    for (const [i, part] of args.parts.entries()) {
      const label = args.parts.length > 1 ? `Part ${i + 1}` : "Post";
      const poll = part.poll ?? (i === 0 ? args.poll : null);
      if (poll && i === 0 && args.question) throw new ConvexError("A question can't have a poll.");
      checkPartRefs({ ...part, poll }, label).forEach(checkRef);
      if (part.diff) checkDiffRef(part.diff);
    }
    const pending = await ctx.db
      .query("scheduledPosts")
      .withIndex("by_user_status", (q) => q.eq("userId", user._id).eq("status", "pending"))
      .take(MAX_SCHEDULED);
    if (pending.length >= MAX_SCHEDULED) throw new ConvexError(`You can schedule up to ${MAX_SCHEDULED} posts.`);
    const id = await ctx.db.insert("scheduledPosts", {
      userId: user._id,
      ...args,
      jobId: null,
      status: "pending",
      error: null,
    });
    const jobId = await ctx.scheduler.runAt(args.runAt, internal.scheduledPosts.run, { scheduledId: id });
    await ctx.db.patch(id, { jobId });
    return id;
  },
});

/** The viewer's scheduled posts, soonest first, with any that failed. */
export const list = query({
  args: {},
  returns: v.array(vScheduled),
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) return [];
    const rows = await ctx.db
      .query("scheduledPosts")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .take(MAX_SCHEDULED * 3);
    return rows.map(({ _id, parts, quoteOfId, question, poll, runAt, status, error }) => ({
      _id,
      parts,
      quoteOfId,
      question,
      poll,
      runAt,
      status,
      error,
    }));
  },
});

/** Cancels a pending post, or dismisses a failed one. */
export const cancel = mutation({
  args: { scheduledId: v.id("scheduledPosts") },
  returns: v.null(),
  handler: async (ctx, { scheduledId }) => {
    const userId = await getAuthUserId(ctx);
    const row = await ctx.db.get(scheduledId);
    if (row === null || row.userId !== userId) return null;
    if (row.status === "pending" && row.jobId) await ctx.scheduler.cancel(row.jobId);
    await ctx.db.delete(scheduledId);
    return null;
  },
});

export const load = internalQuery({
  args: { scheduledId: v.id("scheduledPosts") },
  returns: v.union(
    v.object({
      userId: v.id("users"),
      parts: v.array(vPart),
      quoteOfId: v.union(v.id("posts"), v.null()),
      question: v.boolean(),
      poll: v.union(vPollInput, v.null()),
    }),
    v.null(),
  ),
  handler: async (ctx, { scheduledId }) => {
    const row = await ctx.db.get(scheduledId);
    if (row === null || row.status !== "pending") return null;
    const { userId, parts, quoteOfId, question, poll } = row;
    return { userId, parts, quoteOfId, question, poll };
  },
});

/** Deletes a published row, or records why it failed. */
export const finish = internalMutation({
  args: { scheduledId: v.id("scheduledPosts"), error: v.union(v.string(), v.null()) },
  returns: v.null(),
  handler: async (ctx, { scheduledId, error }) => {
    const row = await ctx.db.get(scheduledId);
    if (row === null) return null;
    if (error === null) await ctx.db.delete(scheduledId);
    else await ctx.db.patch(scheduledId, { status: "failed", error, jobId: null });
    return null;
  },
});

/** Publishes a scheduled post through the same path as Write. */
export const run = internalAction({
  args: { scheduledId: v.id("scheduledPosts") },
  returns: v.null(),
  handler: async (ctx, { scheduledId }) => {
    const row = await ctx.runQuery(internal.scheduledPosts.load, { scheduledId });
    if (row === null) return null;
    let error: string | null = null;
    try {
      if (row.parts.length > 1) {
        await publishThreadAs(ctx, row.userId, {
          parts: row.parts,
          quoteOfId: row.quoteOfId,
          question: row.question,
        });
      } else {
        const part = row.parts[0]!;
        await publishAs(ctx, row.userId, {
          body: part.body,
          sources: part.sources,
          replyToId: null,
          quoteOfId: row.quoteOfId,
          question: row.question,
          poll: part.poll ?? row.poll,
          diff: part.diff ?? null,
          original: part.original ?? null,
        });
      }
    } catch (e) {
      error = e instanceof ConvexError && typeof e.data === "string" ? e.data : "Something went wrong publishing this.";
    }
    await ctx.runMutation(internal.scheduledPosts.finish, { scheduledId, error });
    return null;
  },
});
