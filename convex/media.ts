import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { internalMutation, mutation } from "./functions";
import { requireWriter } from "./guards";
import { enforceLimit } from "./limits";
import type { PostImage } from "./schema";
import { isImageType, isVideoType, MAX_IMAGE_BYTES, MAX_IMAGES, MAX_VIDEO_BYTES, MAX_VIDEO_MS } from "../lib/source";

/*
 * Images and videos on posts (F9). The browser asks for an upload URL (rate
 * limited), posts the file straight to Convex storage, then registers the
 * storage id here, which records who uploaded it. Publishing checks every
 * file again and marks its upload as used; unused uploads are deleted after
 * a day. A post has up to four images or one video. Convex can't read a
 * video's length, so the browser states it and the server checks the limit.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const CLEANUP_BATCH = 100;

/** A short-lived URL to upload one image to. Spends the daily upload limit. */
export const uploadUrl = mutation({
  args: {},
  returns: v.string(),
  handler: async (ctx) => {
    const user = await requireWriter(ctx, "add images");
    await enforceLimit(ctx, user, "media");
    return await ctx.storage.generateUploadUrl();
  },
});

const GONE = "That image isn't available. Add it again.";

/** Why the stored file isn't an image or video OpenHub accepts, or null if it is. */
async function storedMediaProblem(
  ctx: MutationCtx,
  storageId: Id<"_storage">,
): Promise<{ problem: string; video?: never } | { problem: null; video: boolean }> {
  const meta = await ctx.db.system.get("_storage", storageId);
  if (meta === null) return { problem: GONE };
  if (isVideoType(meta.contentType)) {
    if (meta.size > MAX_VIDEO_BYTES) return { problem: "Videos can be at most 50 MB." };
    return { problem: null, video: true };
  }
  if (!isImageType(meta.contentType)) return { problem: "Images must be PNG, JPEG, GIF or WebP; videos MP4 or WebM." };
  if (meta.size > MAX_IMAGE_BYTES) return { problem: "Images can be at most 8 MB." };
  return { problem: null, video: false };
}

/**
 * Records an uploaded file as yours. A file that isn't an accepted image is
 * deleted straight away, and the reason returned (rather than thrown, which
 * would undo the delete).
 */
export const register = mutation({
  args: { storageId: v.id("_storage") },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, { storageId }) => {
    const user = await requireWriter(ctx, "add images");
    const existing = await ctx.db
      .query("uploads")
      .withIndex("by_storage", (q) => q.eq("storageId", storageId))
      .unique();
    if (existing !== null) {
      if (existing.userId === user._id) return null;
      throw new ConvexError(GONE);
    }
    const { problem } = await storedMediaProblem(ctx, storageId);
    if (problem !== null) {
      if (problem !== GONE) await ctx.storage.delete(storageId);
      return problem;
    }
    await ctx.db.insert("uploads", { userId: user._id, storageId, createdAt: Date.now(), postId: null });
    return null;
  },
});

/**
 * Checks a new post's images or video: at most four images, or one video
 * of at most a minute, each your own unused upload of an accepted type and
 * size. Returns them with the uploads to mark once the post exists.
 */
export async function checkImages(
  ctx: MutationCtx,
  author: Doc<"users">,
  images: PostImage[],
): Promise<{ images: PostImage[]; uploads: Id<"uploads">[] }> {
  if (images.length > MAX_IMAGES) throw new ConvexError(`A post can have at most ${MAX_IMAGES} images.`);
  if (new Set(images.map((i) => i.storageId)).size !== images.length) {
    throw new ConvexError("The same image is added twice.");
  }
  const uploads: Id<"uploads">[] = [];
  const cleaned: PostImage[] = [];
  for (const image of images) {
    const upload = await ctx.db
      .query("uploads")
      .withIndex("by_storage", (q) => q.eq("storageId", image.storageId))
      .unique();
    if (upload === null || upload.userId !== author._id || upload.postId !== null) {
      throw new ConvexError(GONE);
    }
    const stored = await storedMediaProblem(ctx, image.storageId);
    if (stored.problem !== null) throw new ConvexError(stored.problem);
    if (stored.video) {
      if (images.length > 1) throw new ConvexError("A post can have four images or one video, not both.");
      const ms = image.durationMs;
      if (ms === undefined || !Number.isFinite(ms) || ms <= 0) throw new ConvexError("That video's length is missing.");
      if (ms > MAX_VIDEO_MS + 500) throw new ConvexError("Videos can be at most 60 seconds.");
      cleaned.push({ storageId: image.storageId, durationMs: Math.round(ms) });
    } else {
      cleaned.push({ storageId: image.storageId });
    }
    uploads.push(upload._id);
  }
  return { images: cleaned, uploads };
}

/** Marks uploads as used by a post, so the cleanup keeps them. */
export async function markUsed(ctx: MutationCtx, uploads: Id<"uploads">[], postId: Id<"posts">): Promise<void> {
  for (const id of uploads) await ctx.db.patch(id, { postId });
}

/** Deletes a post's images from storage. Returns whether more are left. */
export async function deletePostImages(ctx: MutationCtx, postId: Id<"posts">): Promise<boolean> {
  const uploads = await ctx.db
    .query("uploads")
    .withIndex("by_post", (q) => q.eq("postId", postId))
    .take(CLEANUP_BATCH);
  for (const upload of uploads) {
    if (await ctx.db.system.get("_storage", upload.storageId)) await ctx.storage.delete(upload.storageId);
    await ctx.db.delete(upload._id);
  }
  return uploads.length === CLEANUP_BATCH;
}

/** Daily: deletes uploads that never made it into a post. */
export const cleanup = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const cutoff = Date.now() - DAY_MS;
    const stale = await ctx.db
      .query("uploads")
      .withIndex("by_post", (q) => q.eq("postId", null).lt("createdAt", cutoff))
      .take(CLEANUP_BATCH);
    for (const upload of stale) {
      if (await ctx.db.system.get("_storage", upload.storageId)) await ctx.storage.delete(upload.storageId);
      await ctx.db.delete(upload._id);
    }
    if (stale.length === CLEANUP_BATCH) await ctx.scheduler.runAfter(0, internal.media.cleanup, {});
    return null;
  },
});
