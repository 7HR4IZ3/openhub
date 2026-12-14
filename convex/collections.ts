import { getAuthUserId } from "@convex-dev/auth/server";
import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import { ConvexError, v, type Infer } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { internalMutation, mutation } from "./functions";
import { requireUser, requireWriter } from "./guards";
import { isNewAccount } from "./limits";
import { toPublicUser, vPostView, vPublicUser } from "./model";
import { fanoutPool } from "./pools";
import { MAX_LINKS_NEW_ACCOUNT } from "./posts";
import { insertReport } from "./reports";
import { vFileStep, vPostSource } from "./schema";
import { creditOf, vCredit } from "./snippets";
import { blockedPair, canSee, canSeeCollection, isListed, toVisibleViews } from "./visibility";
import {
  countLinks,
  extractMentions,
  MAX_COLLECTION_DESCRIPTION,
  MAX_COLLECTION_ITEMS,
  MAX_COLLECTION_TITLE,
  MAX_COLLECTIONS,
  MAX_ITEM_NOTE,
  slugify,
} from "../lib/source";
import { MAX_TOUR_NOTE } from "../lib/tours";
import { MENTIONS_NOTIFIED } from "../lib/mentions";
import { notify } from "./notify";

/** The gap between neighbours when items are appended or renumbered. */
const STEP = 1024;
/** Below this gap a move renumbers the whole collection first. */
const MIN_GAP = 1e-6;
const BATCH = 200;

const vVisibility = v.union(v.literal("private"), v.literal("public"));
const vItemRef = v.union(
  v.object({ kind: v.literal("snippet"), id: v.id("snippets") }),
  v.object({ kind: v.literal("post"), id: v.id("posts") }),
);

export const vCollectionView = v.object({
  _id: v.id("collections"),
  title: v.string(),
  slug: v.string(),
  description: v.union(v.string(), v.null()),
  visibility: vVisibility,
  itemCount: v.number(),
  owner: vPublicUser,
  viewerIsOwner: v.boolean(),
  /** Waiting for a moderator (owner only). */
  held: v.boolean(),
  /** Removed by moderators (owner only). */
  removed: v.boolean(),
  /** A tour (F38), read one step at a time. */
  isTour: v.boolean(),
  /** The repository a tour's file steps come from, once it has one. */
  tourRepo: v.union(v.object({ owner: v.string(), repo: v.string() }), v.null()),
  /** Chosen by an admin for Explore. */
  staffPick: v.boolean(),
});
export type CollectionView = Infer<typeof vCollectionView>;

export const vItemView = v.object({
  _id: v.id("collectionItems"),
  position: v.number(),
  note: v.union(v.string(), v.null()),
  entry: v.union(
    v.object({
      kind: v.literal("snippet"),
      snippetId: v.id("snippets"),
      source: vPostSource,
      credit: v.union(vCredit, v.null()),
    }),
    v.object({ kind: v.literal("post"), post: vPostView }),
    v.object({ kind: v.literal("file"), step: vFileStep }),
    v.object({ kind: v.literal("unavailable") }),
  ),
});
export type ItemView = Infer<typeof vItemView>;

// ---------------------------------------------------------------- helpers

function cleanTitle(input: string): string {
  const title = input.trim().replace(/\s+/g, " ");
  if (title.length === 0) throw new ConvexError("Give the collection a title.");
  if (title.length > MAX_COLLECTION_TITLE) {
    throw new ConvexError(`Titles can be at most ${MAX_COLLECTION_TITLE} characters.`);
  }
  return title;
}

export function cleanText(input: string | null, max: number, what: string): string | null {
  const text = input?.trim() ?? "";
  if (text.length > max) throw new ConvexError(`${what} can be at most ${max} characters.`);
  return text.length > 0 ? text : null;
}

export async function ownCollection(ctx: QueryCtx, userId: Id<"users">, collectionId: Id<"collections">) {
  const collection = await ctx.db.get(collectionId);
  if (collection === null || collection.ownerId !== userId) throw new ConvexError("That collection doesn't exist.");
  return collection;
}

async function ownItem(ctx: QueryCtx, userId: Id<"users">, itemId: Id<"collectionItems">) {
  const item = await ctx.db.get(itemId);
  if (item === null) throw new ConvexError("That item doesn't exist.");
  const collection = await ownCollection(ctx, userId, item.collectionId);
  return { item, collection };
}

async function uniqueSlug(ctx: QueryCtx, ownerId: Id<"users">, title: string): Promise<string> {
  const base = slugify(title);
  for (let n = 1; ; n++) {
    const slug = n === 1 ? base : `${base}-${n}`;
    const taken = await ctx.db
      .query("collections")
      .withIndex("by_owner_slug", (q) => q.eq("ownerId", ownerId).eq("slug", slug))
      .first();
    if (taken === null) return slug;
  }
}

/**
 * Sets `heldAt` and `listed` after a change. A new account's public
 * collection with more than three links in its description waits for a
 * moderator, as a post would; once it has fewer, it is released.
 */
async function applyHold(ctx: MutationCtx, owner: Doc<"users">, collection: Doc<"collections">) {
  const links = countLinks(collection.description ?? "");
  const hold = collection.visibility === "public" && isNewAccount(owner) && links > MAX_LINKS_NEW_ACCOUNT;
  const heldAt = hold ? (collection.heldAt ?? Date.now()) : null;
  if (hold && !collection.heldAt) {
    await insertReport(ctx, {
      reporterId: null,
      target: { kind: "collection", id: collection._id },
      reason: "spam",
      note: `Held automatically: a new account's collection with ${links} links.`,
    });
  }
  await ctx.db.patch(collection._id, { heldAt, listed: isListed({ ...collection, heldAt }) });
}

/** Everything people can read in a collection: its description and its items' notes. */
async function collectionText(ctx: QueryCtx, collection: Doc<"collections">): Promise<string> {
  const items = await ctx.db
    .query("collectionItems")
    .withIndex("by_collection_position", (q) => q.eq("collectionId", collection._id))
    .take(MAX_COLLECTION_ITEMS);
  return [collection.description ?? "", ...items.map((i) => i.note ?? "")].join("\n");
}

/**
 * Notifies people a listed collection's text tags for the first time
 * (F54): those in `after` and not in `before`, at most ten a save, as a
 * post's edit does. A private, held or removed collection notifies nobody.
 */
export async function notifyCollectionMentions(
  ctx: MutationCtx,
  collection: Doc<"collections">,
  before: string,
  after: string,
) {
  if (!collection.listed) return;
  const already = new Set(extractMentions(before, MAX_COLLECTION_ITEMS));
  const fresh = extractMentions(after, MAX_COLLECTION_ITEMS)
    .filter((login) => !already.has(login))
    .slice(0, MENTIONS_NOTIFIED);
  for (const login of fresh) {
    const user = await ctx.db
      .query("users")
      .withIndex("by_login_lower", (q) => q.eq("loginLower", login))
      .first();
    if (user) {
      await notify(ctx, {
        userId: user._id,
        actorId: collection.ownerId,
        kind: "mention",
        postId: null,
        collectionId: collection._id,
      });
    }
  }
}

export async function toCollectionView(ctx: QueryCtx, viewerId: Id<"users"> | null, c: Doc<"collections">) {
  const owner = await ctx.db.get(c.ownerId);
  if (owner === null) return null;
  const mine = viewerId === c.ownerId;
  return {
    _id: c._id,
    title: c.title,
    slug: c.slug,
    description: c.description,
    visibility: c.visibility,
    itemCount: c.itemCount,
    owner: toPublicUser(owner),
    viewerIsOwner: mine,
    held: mine && !!c.heldAt,
    removed: mine && !!c.removedAt,
    isTour: !!c.isTour,
    tourRepo: c.tourRepo ? { owner: c.tourRepo.owner, repo: c.tourRepo.repo } : null,
    staffPick: !!c.isTour && !!c.staffPickAt,
  };
}

async function renumber(ctx: MutationCtx, collectionId: Id<"collections">) {
  const items = await ctx.db
    .query("collectionItems")
    .withIndex("by_collection_position", (q) => q.eq("collectionId", collectionId))
    .take(MAX_COLLECTION_ITEMS + 1);
  for (const [i, item] of items.entries()) await ctx.db.patch(item._id, { position: (i + 1) * STEP });
}

/** Where a new last item goes. */
export async function appendPosition(ctx: QueryCtx, collectionId: Id<"collections">): Promise<number> {
  return ((await lastItem(ctx, collectionId))?.position ?? 0) + STEP;
}

async function lastItem(ctx: QueryCtx, collectionId: Id<"collections">) {
  return await ctx.db
    .query("collectionItems")
    .withIndex("by_collection_position", (q) => q.eq("collectionId", collectionId))
    .order("desc")
    .first();
}

async function hasFileStep(ctx: QueryCtx, collectionId: Id<"collections">): Promise<boolean> {
  const rows = await ctx.db
    .query("collectionItems")
    .withIndex("by_collection_position", (q) => q.eq("collectionId", collectionId))
    .take(MAX_COLLECTION_ITEMS);
  return rows.some((r) => r.item.kind === "file");
}

// ---------------------------------------------------------------- collections

export const create = mutation({
  args: {
    title: v.string(),
    description: v.union(v.string(), v.null()),
    visibility: vVisibility,
    /** A tour (F38); false when left out. */
    isTour: v.optional(v.boolean()),
  },
  returns: v.object({ _id: v.id("collections"), slug: v.string() }),
  handler: async (ctx, args) => {
    const user = await requireWriter(ctx, "make collections");
    const title = cleanTitle(args.title);
    const description = cleanText(args.description, MAX_COLLECTION_DESCRIPTION, "Descriptions");
    const existing = await ctx.db
      .query("collections")
      .withIndex("by_owner", (q) => q.eq("ownerId", user._id))
      .take(MAX_COLLECTIONS);
    if (existing.length >= MAX_COLLECTIONS) {
      throw new ConvexError(`You can have at most ${MAX_COLLECTIONS} collections.`);
    }
    const slug = await uniqueSlug(ctx, user._id, title);
    const fields = { title, description, visibility: args.visibility, removedAt: null, heldAt: null };
    const id = await ctx.db.insert("collections", {
      ownerId: user._id,
      slug,
      itemCount: 0,
      listed: isListed(fields),
      isTour: args.isTour ?? false,
      tourRepo: null,
      staffPickAt: null,
      ...fields,
    });
    await applyHold(ctx, user, (await ctx.db.get(id))!);
    await notifyCollectionMentions(ctx, (await ctx.db.get(id))!, "", description ?? "");
    return { _id: id, slug };
  },
});

/** Changes the title, description or visibility. The slug, and so the link, stays. */
export const edit = mutation({
  args: {
    collectionId: v.id("collections"),
    title: v.string(),
    description: v.union(v.string(), v.null()),
    visibility: vVisibility,
    /** Left out, it stays as it is. */
    isTour: v.optional(v.boolean()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const user = await requireWriter(ctx, "edit collections");
    const collection = await ownCollection(ctx, user._id, args.collectionId);
    const isTour = args.isTour ?? !!collection.isTour;
    if (!isTour && collection.isTour && (await hasFileStep(ctx, collection._id))) {
      throw new ConvexError("Remove its file steps first: only a tour can hold them.");
    }
    await ctx.db.patch(args.collectionId, {
      title: cleanTitle(args.title),
      description: cleanText(args.description, MAX_COLLECTION_DESCRIPTION, "Descriptions"),
      visibility: args.visibility,
      isTour,
      // A staff pick is a tour; it stops being one with it.
      ...(isTour ? {} : { staffPickAt: null }),
    });
    await applyHold(ctx, user, (await ctx.db.get(args.collectionId))!);
    // Tags are new to readers once the collection is listed: all of its text when it just became so.
    const after = (await ctx.db.get(args.collectionId))!;
    if (collection.listed) {
      await notifyCollectionMentions(ctx, after, collection.description ?? "", after.description ?? "");
    } else {
      await notifyCollectionMentions(ctx, after, "", await collectionText(ctx, after));
    }
    return null;
  },
});

/** Deletes a collection. Its items go in the background; snippets and posts stay. */
export const remove = mutation({
  args: { collectionId: v.id("collections") },
  returns: v.null(),
  handler: async (ctx, { collectionId }) => {
    const user = await requireUser(ctx, "delete collections");
    await ownCollection(ctx, user._id, collectionId);
    await ctx.db.delete(collectionId);
    await fanoutPool.enqueueMutation(ctx, internal.collections.deleteItems, { collectionId });
    return null;
  },
});

export const deleteItems = internalMutation({
  args: { collectionId: v.id("collections") },
  returns: v.null(),
  handler: async (ctx, { collectionId }) => {
    const batch = await ctx.db
      .query("collectionItems")
      .withIndex("by_collection_position", (q) => q.eq("collectionId", collectionId))
      .take(BATCH);
    for (const item of batch) await ctx.db.delete(item._id);
    if (batch.length === BATCH) {
      await fanoutPool.enqueueMutation(ctx, internal.collections.deleteItems, { collectionId });
    }
    return null;
  },
});

// ---------------------------------------------------------------- items

/**
 * Adds one of your snippets, or a post you can see, at the end. Adding
 * something already there returns the existing item.
 */
export const addItem = mutation({
  args: { collectionId: v.id("collections"), item: vItemRef },
  returns: v.id("collectionItems"),
  handler: async (ctx, { collectionId, item }) => {
    const user = await requireWriter(ctx, "edit collections");
    const collection = await ownCollection(ctx, user._id, collectionId);
    if (item.kind === "snippet") {
      const snippet = await ctx.db.get(item.id);
      if (snippet === null || snippet.ownerId !== user._id) throw new ConvexError("That snippet doesn't exist.");
    } else {
      const post = await ctx.db.get(item.id);
      if (post === null || post.removedAt || post.heldAt || !(await canSee(ctx, user._id, post))) {
        throw new ConvexError("This post isn't available.");
      }
    }
    const existing = await ctx.db
      .query("collectionItems")
      .withIndex("by_collection_item", (q) => q.eq("collectionId", collectionId).eq("item.id", item.id))
      .first();
    if (existing) return existing._id;
    if (collection.itemCount >= MAX_COLLECTION_ITEMS) {
      throw new ConvexError(`A collection can hold at most ${MAX_COLLECTION_ITEMS} items.`);
    }
    const last = await lastItem(ctx, collectionId);
    return await ctx.db.insert("collectionItems", {
      collectionId,
      item,
      note: null,
      position: (last?.position ?? 0) + STEP,
    });
  },
});

export const removeItem = mutation({
  args: { itemId: v.id("collectionItems") },
  returns: v.null(),
  handler: async (ctx, { itemId }) => {
    const user = await requireUser(ctx, "edit collections");
    const { item, collection } = await ownItem(ctx, user._id, itemId);
    await ctx.db.delete(itemId);
    // A tour without file steps may be about another repository next.
    if (item.item.kind === "file" && !(await hasFileStep(ctx, collection._id))) {
      await ctx.db.patch(collection._id, { tourRepo: null });
    }
    return null;
  },
});

/** The item's public note, separate from a snippet's private one. */
export const setItemNote = mutation({
  args: { itemId: v.id("collectionItems"), note: v.union(v.string(), v.null()) },
  returns: v.null(),
  handler: async (ctx, { itemId, note }) => {
    const user = await requireWriter(ctx, "edit collections");
    const { item, collection } = await ownItem(ctx, user._id, itemId);
    // A tour's notes are its prose, so they may be longer.
    const cleaned = cleanText(note, collection.isTour ? MAX_TOUR_NOTE : MAX_ITEM_NOTE, "Notes");
    await ctx.db.patch(itemId, { note: cleaned });
    await notifyCollectionMentions(ctx, collection, item.note ?? "", cleaned ?? "");
    return null;
  },
});

/**
 * Moves an item to just before `beforeId`, or to the end when it is null:
 * one write at the midpoint of its new neighbours. When they are too close,
 * the collection (at most 500 items) is renumbered first.
 */
export const moveItem = mutation({
  args: { itemId: v.id("collectionItems"), beforeId: v.union(v.id("collectionItems"), v.null()) },
  returns: v.null(),
  handler: async (ctx, { itemId, beforeId }) => {
    const user = await requireUser(ctx, "edit collections");
    const { item, collection } = await ownItem(ctx, user._id, itemId);
    if (beforeId === itemId) return null;
    const place = async (): Promise<number | null> => {
      if (beforeId === null) {
        const last = await lastItem(ctx, collection._id);
        return last === null || last._id === itemId ? null : last.position + STEP;
      }
      const before = await ctx.db.get(beforeId);
      if (before === null || before.collectionId !== collection._id) throw new ConvexError("That item doesn't exist.");
      const prev = await ctx.db
        .query("collectionItems")
        .withIndex("by_collection_position", (q) =>
          q.eq("collectionId", collection._id).lt("position", before.position),
        )
        .order("desc")
        .first();
      if (prev?._id === itemId) return null;
      if (prev === null) return before.position - STEP;
      if (before.position - prev.position < MIN_GAP) return Number.NaN;
      return (prev.position + before.position) / 2;
    };
    let position = await place();
    if (Number.isNaN(position)) {
      await renumber(ctx, collection._id);
      position = await place();
    }
    if (position !== null && position !== item.position) await ctx.db.patch(itemId, { position: position! });
    return null;
  },
});

// ---------------------------------------------------------------- reading

export async function findCollection(ctx: QueryCtx, login: string, slug: string) {
  const owner =
    (await ctx.db
      .query("users")
      .withIndex("by_login", (q) => q.eq("login", login))
      .first()) ??
    (await ctx.db
      .query("users")
      .withIndex("by_login_lower", (q) => q.eq("loginLower", login.toLowerCase()))
      .first());
  if (owner === null) return null;
  return await ctx.db
    .query("collections")
    .withIndex("by_owner_slug", (q) => q.eq("ownerId", owner._id).eq("slug", slug))
    .first();
}

/**
 * A collection, or null when it doesn't exist or the viewer can't see it:
 * private, held or removed (except to its owner), its owner suspended, or a
 * block either way.
 */
export const get = query({
  args: { login: v.string(), slug: v.string() },
  returns: v.union(vCollectionView, v.null()),
  handler: async (ctx, { login, slug }) => {
    const viewerId = await getAuthUserId(ctx);
    const collection = await findCollection(ctx, login, slug);
    if (collection === null || !(await canSeeCollection(ctx, viewerId, collection))) return null;
    return await toCollectionView(ctx, viewerId, collection);
  },
});

/** A collection's items in order. Posts the viewer can't see are "unavailable". */
export const items = query({
  args: { collectionId: v.id("collections"), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(vItemView),
  handler: async (ctx, { collectionId, paginationOpts }) => {
    const viewerId = await getAuthUserId(ctx);
    const collection = await ctx.db.get(collectionId);
    if (collection === null || !(await canSeeCollection(ctx, viewerId, collection))) {
      throw new ConvexError("That collection isn't available.");
    }
    const page = await ctx.db
      .query("collectionItems")
      .withIndex("by_collection_position", (q) => q.eq("collectionId", collectionId))
      .paginate(paginationOpts);
    const out: ItemView[] = [];
    for (const row of page.page) out.push(await toItemView(ctx, viewerId, row));
    return { ...page, page: out };
  },
});

/** One item as a viewer sees it. Posts they can't see, and deleted snippets, are "unavailable". */
export async function toItemView(
  ctx: QueryCtx,
  viewerId: Id<"users"> | null,
  row: Doc<"collectionItems">,
): Promise<ItemView> {
  let entry: ItemView["entry"] = { kind: "unavailable" };
  if (row.item.kind === "file") {
    entry = { kind: "file", step: row.item.step };
  } else if (row.item.kind === "snippet") {
    const snippet = await ctx.db.get(row.item.id);
    if (snippet) {
      entry = {
        kind: "snippet",
        snippetId: snippet._id,
        source: snippet.source,
        credit: await creditOf(ctx, viewerId, snippet.forkOf),
      };
    }
  } else {
    const post = await ctx.db.get(row.item.id);
    const [view] = post && !post.heldAt ? await toVisibleViews(ctx, viewerId, [post], { tombstones: false }) : [];
    if (view) entry = { kind: "post", post: view };
  }
  return { _id: row._id, position: row.position, note: row.note, entry };
}

const vSummary = v.object({
  _id: v.id("collections"),
  title: v.string(),
  slug: v.string(),
  description: v.union(v.string(), v.null()),
  visibility: vVisibility,
  itemCount: v.number(),
  held: v.boolean(),
  removed: v.boolean(),
  isTour: v.boolean(),
});

/** A person's collections: all of them for the owner, the listed ones for anyone else. */
export const byOwner = query({
  args: { ownerId: v.id("users"), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(vSummary),
  handler: async (ctx, { ownerId, paginationOpts }) => {
    const viewerId = await getAuthUserId(ctx);
    const mine = viewerId === ownerId;
    const owner = await ctx.db.get(ownerId);
    const hidden =
      owner === null ||
      (!mine && (!!owner.suspendedAt || (viewerId !== null && (await blockedPair(ctx, viewerId, ownerId)))));
    if (hidden) return { page: [], isDone: true, continueCursor: "" };
    const q = mine
      ? ctx.db.query("collections").withIndex("by_owner", (q) => q.eq("ownerId", ownerId))
      : ctx.db.query("collections").withIndex("by_owner_listed", (q) => q.eq("ownerId", ownerId).eq("listed", true));
    const page = await q.order("desc").paginate(paginationOpts);
    return {
      ...page,
      page: page.page.map((c) => ({
        _id: c._id,
        title: c.title,
        slug: c.slug,
        description: c.description,
        visibility: c.visibility,
        itemCount: c.itemCount,
        held: mine && !!c.heldAt,
        removed: mine && !!c.removedAt,
        isTour: !!c.isTour,
      })),
    };
  },
});

/**
 * The viewer's collections for "Add to collection", newest first, each
 * saying whether it already holds `itemId`.
 */
export const mine = query({
  args: { itemId: v.union(v.id("snippets"), v.id("posts"), v.null()) },
  returns: v.array(v.object({ _id: v.id("collections"), title: v.string(), contains: v.boolean() })),
  handler: async (ctx, { itemId }) => {
    const user = await requireUser(ctx, "see your collections");
    const rows = await ctx.db
      .query("collections")
      .withIndex("by_owner", (q) => q.eq("ownerId", user._id))
      .order("desc")
      .take(MAX_COLLECTIONS);
    const out = [];
    for (const c of rows) {
      const contains =
        itemId !== null &&
        (await ctx.db
          .query("collectionItems")
          .withIndex("by_collection_item", (q) => q.eq("collectionId", c._id).eq("item.id", itemId))
          .first()) !== null;
      out.push({ _id: c._id, title: c.title, contains });
    }
    return out;
  },
});

/** How many listed collections a person has, for their profile (up to 100). */
export async function listedCount(ctx: QueryCtx, ownerId: Id<"users">): Promise<number> {
  const rows = await ctx.db
    .query("collections")
    .withIndex("by_owner_listed", (q) => q.eq("ownerId", ownerId).eq("listed", true))
    .take(MAX_COLLECTIONS);
  return rows.length;
}
