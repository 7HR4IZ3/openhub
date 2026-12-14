import { getAuthUserId } from "@convex-dev/auth/server";
import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { action, internalQuery, query, type QueryCtx } from "./_generated/server";
import {
  appendPosition,
  cleanText,
  findCollection,
  notifyCollectionMentions,
  toCollectionView,
  toItemView,
  vCollectionView,
  vItemView,
} from "./collections";
import { internalMutation, mutation } from "./functions";
import { fetchBranchHead, fetchRepoMeta } from "./github";
import { userToken } from "./githubTokens";
import { requireRole, requireWriterById } from "./guards";
import { toPublicUser, vPublicUser } from "./model";
import { fetchFile } from "./quote";
import { vFileStep } from "./schema";
import { canSeeCollection } from "./visibility";
import { ownerKeyRange } from "../lib/owners";
import { isGitHubLogin, MAX_COLLECTION_ITEMS, repoKey, splitLines } from "../lib/source";
import {
  isPinned,
  isTourArea,
  MAX_REPO_TOURS,
  MAX_STAFF_PICKS,
  MAX_TOUR_NOTE,
  parseStepLink,
  stepLabel,
  stepTitle,
} from "../lib/tours";

/*
 * Tours (F38). A tour is a collection read one step at a time in the
 * reader. Besides snippets and posts, it holds file steps: a whole file or a
 * range of it, pinned to a commit of one public repository, which the
 * reader fetches when the step is opened. Nothing of the file is stored.
 */

const PRIVATE = "Only files from public repositories can be in a tour.";

export const vTourSummary = v.object({
  _id: v.id("collections"),
  title: v.string(),
  slug: v.string(),
  description: v.union(v.string(), v.null()),
  itemCount: v.number(),
  owner: vPublicUser,
  tourRepo: v.union(v.object({ owner: v.string(), repo: v.string() }), v.null()),
  area: v.union(v.string(), v.null()),
});

/** Your own tour, for adding a step; throws when it isn't yours or isn't a tour. */
export const ownTour = internalQuery({
  args: { userId: v.id("users"), collectionId: v.id("collections") },
  returns: v.object({ repoKey: v.union(v.string(), v.null()), itemCount: v.number() }),
  handler: async (ctx, { userId, collectionId }) => {
    await requireWriterById(ctx, userId);
    const collection = await ctx.db.get(collectionId);
    if (collection === null || collection.ownerId !== userId) throw new ConvexError("That collection doesn't exist.");
    if (!collection.isTour) throw new ConvexError("Files can only be added to a tour.");
    return { repoKey: collection.tourRepo?.repoKey ?? null, itemCount: collection.itemCount };
  },
});

/**
 * Adds a file step from a GitHub or reader link: the repository must be
 * public, a branch or tag is pinned to its current commit, and the file and
 * lines must exist there. The first file step sets the tour's repository;
 * every later one must come from it.
 */
export const addStep = action({
  args: { collectionId: v.id("collections"), link: v.string(), note: v.union(v.string(), v.null()) },
  returns: v.id("collectionItems"),
  handler: async (ctx, { collectionId, link, note }): Promise<Id<"collectionItems">> => {
    const userId = await ctx.runQuery(internal.users.currentUserId, {});
    if (userId === null) throw new ConvexError("Sign in to edit tours.");
    const parsed = parseStepLink(link);
    if (!parsed) throw new ConvexError("Paste a link to a file, on GitHub or in the reader.");
    const tour = await ctx.runQuery(internal.tours.ownTour, { userId, collectionId });
    if (tour.itemCount >= MAX_COLLECTION_ITEMS) {
      throw new ConvexError(`A tour can have at most ${MAX_COLLECTION_ITEMS} steps.`);
    }
    if (tour.repoKey !== null && tour.repoKey !== repoKey(parsed.owner, parsed.repo)) {
      throw new ConvexError("A tour stays in one repository. Add files from the one its other steps come from.");
    }
    await ctx.runMutation(internal.quote.spendFetch, { userId, count: 1 });
    const meta = await fetchRepoMeta(parsed.owner, parsed.repo, await userToken(ctx, userId));
    if (meta === null || meta.private) throw new ConvexError(PRIVATE);
    let sha: string | null;
    if (isPinned(parsed.ref)) {
      sha = parsed.ref.toLowerCase();
    } else {
      try {
        sha = await fetchBranchHead(meta.owner, meta.repo, parsed.ref);
      } catch {
        throw new ConvexError("GitHub didn't answer. Try again shortly.");
      }
      if (sha === null) throw new ConvexError(`${meta.owner}/${meta.repo} has no branch or tag called ${parsed.ref}.`);
    }
    // Anonymous, so only a public file can be read.
    const text = await fetchFile(meta.owner, meta.repo, sha, parsed.path);
    const lineCount = splitLines(text).length;
    if (parsed.range && parsed.range.end > lineCount) throw new ConvexError("Those lines aren't in the file.");
    return await ctx.runMutation(internal.tours.insertStep, {
      userId,
      collectionId,
      note,
      step: {
        provider: "github",
        owner: meta.owner,
        repo: meta.repo,
        commitSha: sha,
        ref: isPinned(parsed.ref) ? null : parsed.ref.slice(0, 200),
        path: parsed.path,
        startLine: parsed.range?.start ?? null,
        endLine: parsed.range?.end ?? null,
      },
    });
  },
});

export const insertStep = internalMutation({
  args: {
    userId: v.id("users"),
    collectionId: v.id("collections"),
    step: vFileStep,
    note: v.union(v.string(), v.null()),
  },
  returns: v.id("collectionItems"),
  handler: async (ctx, { userId, collectionId, step, note }) => {
    await requireWriterById(ctx, userId);
    const collection = await ctx.db.get(collectionId);
    if (collection === null || collection.ownerId !== userId || !collection.isTour) {
      throw new ConvexError("That tour doesn't exist.");
    }
    if (collection.itemCount >= MAX_COLLECTION_ITEMS) {
      throw new ConvexError(`A tour can have at most ${MAX_COLLECTION_ITEMS} steps.`);
    }
    const key = repoKey(step.owner, step.repo);
    // Checked again here: another step may have set the repository while this one was fetched.
    if (collection.tourRepo && collection.tourRepo.repoKey !== key) {
      throw new ConvexError("A tour stays in one repository. Add files from the one its other steps come from.");
    }
    if (!collection.tourRepo) {
      await ctx.db.patch(collectionId, { tourRepo: { owner: step.owner, repo: step.repo, repoKey: key } });
    }
    const cleaned = cleanText(note, MAX_TOUR_NOTE, "Notes");
    const id = await ctx.db.insert("collectionItems", {
      collectionId,
      item: { kind: "file", step },
      note: cleaned,
      position: await appendPosition(ctx, collectionId),
    });
    await notifyCollectionMentions(ctx, collection, "", cleaned ?? "");
    return id;
  },
});

/**
 * Step `n` (from 1) of a tour, with the tour and how many steps it has.
 * Null when there is no such step, it isn't a tour, or the viewer can't
 * see it (private, held or removed except to its owner, a block).
 */
/** One row of a tour's outline: what kind of step it is, its file and lines, and a title from its note. */
const vOutlineEntry = v.object({
  kind: v.union(v.literal("file"), v.literal("snippet"), v.literal("post")),
  /** `path:start–end` for a file step; null for snippets and posts, so no other document is read. */
  label: v.union(v.string(), v.null()),
  title: v.union(v.string(), v.null()),
});

export const step = query({
  args: { login: v.string(), slug: v.string(), n: v.number() },
  returns: v.union(
    v.object({ tour: vCollectionView, count: v.number(), item: vItemView, outline: v.array(vOutlineEntry) }),
    v.null(),
  ),
  handler: async (ctx, { login, slug, n }) => {
    if (!Number.isInteger(n) || n < 1 || n > MAX_COLLECTION_ITEMS) return null;
    const viewerId = await getAuthUserId(ctx);
    const collection = await findCollection(ctx, login, slug);
    if (collection === null || !collection.isTour || !(await canSeeCollection(ctx, viewerId, collection))) return null;
    // Every step, for the outline; a tour holds at most MAX_COLLECTION_ITEMS.
    const rows = await ctx.db
      .query("collectionItems")
      .withIndex("by_collection_position", (q) => q.eq("collectionId", collection._id))
      .take(MAX_COLLECTION_ITEMS);
    const row = rows[n - 1];
    const tour = await toCollectionView(ctx, viewerId, collection);
    if (row === undefined || tour === null) return null;
    const outline = rows.map((r) => ({
      kind: r.item.kind,
      label: r.item.kind === "file" ? stepLabel(r.item.step) : null,
      title: stepTitle(r.note),
    }));
    return { tour, count: collection.itemCount, item: await toItemView(ctx, viewerId, row), outline };
  },
});

async function summaries(ctx: QueryCtx, viewerId: Id<"users"> | null, rows: Doc<"collections">[]) {
  const out = [];
  for (const c of rows) {
    if (!(await canSeeCollection(ctx, viewerId, c))) continue;
    const owner = await ctx.db.get(c.ownerId);
    if (owner === null) continue;
    out.push({
      _id: c._id,
      title: c.title,
      slug: c.slug,
      description: c.description,
      itemCount: c.itemCount,
      owner: toPublicUser(owner),
      tourRepo: c.tourRepo ? { owner: c.tourRepo.owner, repo: c.tourRepo.repo } : null,
      area: c.area ?? null,
    });
  }
  return out;
}

/** Public tours of a repository, for its page in the reader. */
export const forRepo = query({
  args: { owner: v.string(), repo: v.string() },
  returns: v.array(vTourSummary),
  handler: async (ctx, { owner, repo }) => {
    const viewerId = await getAuthUserId(ctx);
    const rows = await ctx.db
      .query("collections")
      .withIndex("by_tour_repo", (q) =>
        q.eq("isTour", true).eq("tourRepo.repoKey", repoKey(owner, repo)).eq("listed", true),
      )
      .order("desc")
      .take(MAX_REPO_TOURS);
    return await summaries(ctx, viewerId, rows);
  },
});

/** Public tours of any of one owner's repositories (F53), newest first. */
export const forOwner = query({
  args: { owner: v.string() },
  returns: v.array(vTourSummary),
  handler: async (ctx, { owner }) => {
    if (!isGitHubLogin(owner)) return [];
    const { lo, hi } = ownerKeyRange(owner);
    const viewerId = await getAuthUserId(ctx);
    const rows = await ctx.db
      .query("collections")
      .withIndex("by_tour_repo", (q) => q.eq("isTour", true).gte("tourRepo.repoKey", lo).lt("tourRepo.repoKey", hi))
      .take(MAX_REPO_TOURS * 3);
    const listed = rows.filter((c) => c.listed).sort((a, b) => b._creationTime - a._creationTime);
    return (await summaries(ctx, viewerId, listed)).slice(0, MAX_REPO_TOURS);
  },
});

/** Staff picks for Explore: public tours an admin chose, the newest choice first. */
export const staffPicks = query({
  args: {},
  returns: v.array(vTourSummary),
  handler: async (ctx) => {
    const viewerId = await getAuthUserId(ctx);
    const rows = await ctx.db
      .query("collections")
      .withIndex("by_staff_pick", (q) => q.eq("isTour", true).eq("listed", true).gt("staffPickAt", 0))
      .order("desc")
      .take(MAX_STAFF_PICKS);
    return await summaries(ctx, viewerId, rows);
  },
});

/** Admins only: shows a public tour on Explore, or stops showing it. */
export const setStaffPick = mutation({
  args: { collectionId: v.id("collections"), picked: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { collectionId, picked }) => {
    await requireRole(ctx, "admin");
    const collection = await ctx.db.get(collectionId);
    if (collection === null) throw new ConvexError("That collection doesn't exist.");
    if (picked && !(collection.isTour && collection.listed)) {
      throw new ConvexError("Only a public tour can be a staff pick.");
    }
    await ctx.db.patch(collectionId, { staffPickAt: picked ? Date.now() : null });
    return null;
  },
});

/**
 * The tour library (`/explore/tours`): every public tour, staff picks first
 * in the order they were picked, then the rest newest first. With an area,
 * only that area's tours. Anyone can read it, signed in or not.
 */
export const library = query({
  args: { area: v.union(v.string(), v.null()), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(vTourSummary),
  handler: async (ctx, { area, paginationOpts }) => {
    const viewerId = await getAuthUserId(ctx);
    const rows = isTourArea(area)
      ? ctx.db
          .query("collections")
          .withIndex("by_tour_area", (q) => q.eq("isTour", true).eq("listed", true).eq("area", area))
      : ctx.db.query("collections").withIndex("by_staff_pick", (q) => q.eq("isTour", true).eq("listed", true));
    const result = await rows.order("desc").paginate(paginationOpts);
    return { ...result, page: await summaries(ctx, viewerId, result.page) };
  },
});

/** Admins only: files a tour under one of the library's areas, or under none. */
export const setArea = mutation({
  args: { collectionId: v.id("collections"), area: v.union(v.string(), v.null()) },
  returns: v.null(),
  handler: async (ctx, { collectionId, area }) => {
    await requireRole(ctx, "admin");
    const collection = await ctx.db.get(collectionId);
    if (collection === null || !collection.isTour) throw new ConvexError("That tour doesn't exist.");
    if (area !== null && !isTourArea(area)) throw new ConvexError("That isn't one of the library's areas.");
    await ctx.db.patch(collectionId, { area });
    return null;
  },
});
