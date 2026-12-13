import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { query, type MutationCtx } from "./_generated/server";
import { internalMutation, mutation } from "./functions";
import { requireUser } from "./guards";
import { vPostView } from "./model";
import { fanoutPool } from "./pools";
import { toVisibleViews } from "./visibility";
import { MAX_FOLDER_NAME, MAX_FOLDERS } from "../lib/source";


const BATCH = 200;

const vFolder = v.object({ _id: v.id("bookmarkFolders"), name: v.string(), count: v.number() });

function cleanName(input: string): string {
  const name = input.trim().replace(/\s+/g, " ");
  if (name.length === 0) throw new ConvexError("Give the folder a name.");
  if (name.length > MAX_FOLDER_NAME) throw new ConvexError(`Folder names can be at most ${MAX_FOLDER_NAME} characters.`);
  return name;
}

async function assertUnique(ctx: MutationCtx, userId: Id<"users">, name: string, except?: Id<"bookmarkFolders">) {
  const clash = await ctx.db
    .query("bookmarkFolders")
    .withIndex("by_user_name", (q) => q.eq("userId", userId).eq("nameLower", name.toLowerCase()))
    .first();
  if (clash && clash._id !== except) throw new ConvexError("You already have a folder with that name.");
}

async function ownFolder(ctx: MutationCtx, userId: Id<"users">, folderId: Id<"bookmarkFolders">) {
  const folder = await ctx.db.get(folderId);
  if (folder === null || folder.userId !== userId) throw new ConvexError("That folder doesn't exist.");
  return folder;
}

/** The viewer's folders, by name. */
export const folders = query({
  args: {},
  returns: v.array(vFolder),
  handler: async (ctx) => {
    const user = await requireUser(ctx, "see your bookmarks");
    const rows = await ctx.db
      .query("bookmarkFolders")
      .withIndex("by_user_name", (q) => q.eq("userId", user._id))
      .take(MAX_FOLDERS);
    return rows.map((f) => ({ _id: f._id, name: f.name, count: f.count }));
  },
});

export const createFolder = mutation({
  args: { name: v.string() },
  returns: v.id("bookmarkFolders"),
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, "make folders");
    const name = cleanName(args.name);
    const existing = await ctx.db
      .query("bookmarkFolders")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .take(MAX_FOLDERS);
    if (existing.length >= MAX_FOLDERS) throw new ConvexError(`You can have at most ${MAX_FOLDERS} folders.`);
    await assertUnique(ctx, user._id, name);
    return await ctx.db.insert("bookmarkFolders", { userId: user._id, name, nameLower: name.toLowerCase(), count: 0 });
  },
});

export const renameFolder = mutation({
  args: { folderId: v.id("bookmarkFolders"), name: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, "rename folders");
    await ownFolder(ctx, user._id, args.folderId);
    const name = cleanName(args.name);
    await assertUnique(ctx, user._id, name, args.folderId);
    await ctx.db.patch(args.folderId, { name, nameLower: name.toLowerCase() });
    return null;
  },
});

/** Deletes a folder. Its bookmarks are kept, moved out of it in the background. */
export const deleteFolder = mutation({
  args: { folderId: v.id("bookmarkFolders") },
  returns: v.null(),
  handler: async (ctx, { folderId }) => {
    const user = await requireUser(ctx, "delete folders");
    await ownFolder(ctx, user._id, folderId);
    await ctx.db.delete(folderId);
    await fanoutPool.enqueueMutation(ctx, internal.bookmarks.emptyFolder, { userId: user._id, folderId });
    return null;
  },
});

/** Moves a deleted folder's bookmarks out of it, a batch at a time. */
export const emptyFolder = internalMutation({
  args: { userId: v.id("users"), folderId: v.id("bookmarkFolders") },
  returns: v.null(),
  handler: async (ctx, { userId, folderId }) => {
    const batch = await ctx.db
      .query("bookmarks")
      .withIndex("by_user_folder", (q) => q.eq("userId", userId).eq("folderId", folderId))
      .take(BATCH);
    for (const b of batch) await ctx.db.patch(b._id, { folderId: null });
    if (batch.length === BATCH) {
      await fanoutPool.enqueueMutation(ctx, internal.bookmarks.emptyFolder, { userId, folderId });
    }
    return null;
  },
});

/** Moves a bookmarked post into a folder, or out of any (`folderId: null`). */
export const move = mutation({
  args: { postId: v.id("posts"), folderId: v.union(v.id("bookmarkFolders"), v.null()) },
  returns: v.null(),
  handler: async (ctx, { postId, folderId }) => {
    const user = await requireUser(ctx, "organise bookmarks");
    const bookmark = await ctx.db
      .query("bookmarks")
      .withIndex("by_pair", (q) => q.eq("userId", user._id).eq("postId", postId))
      .unique();
    if (bookmark === null) throw new ConvexError("Bookmark the post first.");
    if (folderId) await ownFolder(ctx, user._id, folderId);
    if ((bookmark.folderId ?? null) !== folderId) await ctx.db.patch(bookmark._id, { folderId });
    return null;
  },
});

/** The posts in one of the viewer's folders, most recently saved first. */
export const inFolder = query({
  args: { folderId: v.id("bookmarkFolders"), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(vPostView),
  handler: async (ctx, { folderId, paginationOpts }) => {
    const user = await requireUser(ctx, "see your bookmarks");
    const folder = await ctx.db.get(folderId);
    if (folder === null || folder.userId !== user._id) throw new ConvexError("That folder doesn't exist.");
    const page = await ctx.db
      .query("bookmarks")
      .withIndex("by_user_folder", (q) => q.eq("userId", user._id).eq("folderId", folderId))
      .order("desc")
      .paginate(paginationOpts);
    const posts: Doc<"posts">[] = [];
    for (const b of page.page) {
      const post = await ctx.db.get(b.postId);
      if (post) posts.push(post);
    }
    return { ...page, page: await toVisibleViews(ctx, user._id, posts, { tombstones: false }) };
  },
});

/** Which folder the viewer keeps a post in, for the post menu. */
export const folderOf = query({
  args: { postId: v.id("posts") },
  returns: v.union(v.id("bookmarkFolders"), v.null()),
  handler: async (ctx, { postId }) => {
    const user = await requireUser(ctx, "see your bookmarks");
    const bookmark = await ctx.db
      .query("bookmarks")
      .withIndex("by_pair", (q) => q.eq("userId", user._id).eq("postId", postId))
      .unique();
    return bookmark?.folderId ?? null;
  },
});
