import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalAction, internalQuery } from "./_generated/server";
import { appendPosition, cleanText } from "./collections";
import { internalMutation } from "./functions";
import { fetchRepoMeta } from "./github";
import { userToken } from "./githubTokens";
import { requireWriterById } from "./guards";
import { fetchFile } from "./quote";
import { vFileStep } from "./schema";
import { TOUR_SEED, type SeedTour } from "./tourSeedData";
import { isListed } from "./visibility";
import { isFullSha, MAX_COLLECTION_ITEMS, MAX_COLLECTIONS, repoKey, slugify, splitLines } from "../lib/source";
import { isTourArea, MAX_TOUR_NOTE } from "../lib/tours";

/*
 * Seeds the tour library (F38) with the tours in `tourSeedData.ts`, as
 * public tours by one account. The owner runs it once after deploying:
 *
 *   npx convex run --prod tourSeed:run '{"login":"<GitHub login>"}'
 *
 * It is safe to run again: a tour whose slug the account already has is
 * skipped, so a run that stopped part-way picks up where it left off. Each
 * repository is checked to be public and each range to be in its file at the
 * pinned commit before anything is stored, as `tours.addStep` would.
 */

const vOutcome = v.object({
  created: v.array(v.string()),
  skipped: v.array(v.string()),
  failed: v.array(v.object({ slug: v.string(), reason: v.string() })),
});

/** The account the tours will belong to, by GitHub login. */
export const ownerByLogin = internalQuery({
  args: { login: v.string() },
  returns: v.union(v.id("users"), v.null()),
  handler: async (ctx, { login }) => {
    const user = await ctx.db
      .query("users")
      .withIndex("by_login_lower", (q) => q.eq("loginLower", login.toLowerCase()))
      .first();
    return user?._id ?? null;
  },
});

export const hasSlug = internalQuery({
  args: { ownerId: v.id("users"), slug: v.string() },
  returns: v.boolean(),
  handler: async (ctx, { ownerId, slug }) => {
    const row = await ctx.db
      .query("collections")
      .withIndex("by_owner_slug", (q) => q.eq("ownerId", ownerId).eq("slug", slug))
      .first();
    return row !== null;
  },
});

/** Problems with a seed tour that need no network to find; empty when there are none. */
export function seedProblems(tour: SeedTour): string[] {
  const out: string[] = [];
  if (!isFullSha(tour.commitSha)) out.push("the commit isn't a full SHA");
  if (!isTourArea(tour.area)) out.push(`"${tour.area}" isn't an area`);
  if (tour.steps.length === 0 || tour.steps.length > MAX_COLLECTION_ITEMS) out.push("it has no steps or too many");
  for (const s of tour.steps) {
    const range =
      s.startLine === null ? s.endLine === null : s.endLine !== null && 1 <= s.startLine && s.startLine <= s.endLine;
    if (!range) out.push(`${s.path} has a bad range`);
    if (s.note.trim().length === 0 || s.note.length > MAX_TOUR_NOTE) out.push(`${s.path} has an empty or long note`);
  }
  return out;
}

function reasonOf(e: unknown): string {
  if (e instanceof ConvexError) return String(e.data);
  return e instanceof Error ? e.message : String(e);
}

export const run = internalAction({
  args: { login: v.string() },
  returns: vOutcome,
  handler: async (ctx, { login }) => {
    const ownerId: Id<"users"> | null = await ctx.runQuery(internal.tourSeed.ownerByLogin, { login });
    if (ownerId === null) throw new ConvexError(`No account signs in as ${login}. Sign in once, then run this again.`);
    const token = await userToken(ctx, ownerId);
    const created: string[] = [];
    const skipped: string[] = [];
    const failed: { slug: string; reason: string }[] = [];
    // Picked a second apart, the first tour last, so the library keeps the file's order.
    const base = Date.now();
    for (const [i, tour] of TOUR_SEED.entries()) {
      const slug = slugify(tour.title);
      try {
        if (await ctx.runQuery(internal.tourSeed.hasSlug, { ownerId, slug })) {
          skipped.push(slug);
          continue;
        }
        const problems = seedProblems(tour);
        if (problems.length > 0) throw new Error(problems.join("; "));
        const meta = await fetchRepoMeta(tour.owner, tour.repo, token);
        if (meta === null || meta.private) throw new Error(`${tour.owner}/${tour.repo} isn't a public repository.`);
        const sha = tour.commitSha.toLowerCase();
        const paths = [...new Set(tour.steps.map((s) => s.path))];
        const texts = await Promise.all(paths.map((p) => fetchFile(meta.owner, meta.repo, sha, p)));
        const lines = new Map(paths.map((p, k) => [p, splitLines(texts[k]!).length]));
        for (const s of tour.steps) {
          if (s.endLine !== null && s.endLine > lines.get(s.path)!)
            throw new Error(`${s.path} is shorter than line ${s.endLine}.`);
        }
        const inserted = await ctx.runMutation(internal.tourSeed.insertTour, {
          ownerId,
          title: tour.title,
          description: tour.description,
          area: tour.area,
          staffPickAt: base - i * 1000,
          steps: tour.steps.map((s) => ({
            note: s.note,
            step: {
              provider: "github" as const,
              owner: meta.owner,
              repo: meta.repo,
              commitSha: sha,
              ref: tour.ref,
              path: s.path,
              startLine: s.startLine,
              endLine: s.endLine,
            },
          })),
        });
        (inserted ? created : skipped).push(slug);
      } catch (e) {
        failed.push({ slug, reason: reasonOf(e) });
      }
    }
    return { created, skipped, failed };
  },
});

/**
 * Stores one checked tour, public and listed, with its steps in order.
 * False when the account already has a collection with its slug.
 */
export const insertTour = internalMutation({
  args: {
    ownerId: v.id("users"),
    title: v.string(),
    description: v.string(),
    area: v.string(),
    staffPickAt: v.number(),
    steps: v.array(v.object({ step: vFileStep, note: v.string() })),
  },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    await requireWriterById(ctx, args.ownerId);
    const slug = slugify(args.title);
    const taken = await ctx.db
      .query("collections")
      .withIndex("by_owner_slug", (q) => q.eq("ownerId", args.ownerId).eq("slug", slug))
      .first();
    if (taken !== null) return false;
    const existing = await ctx.db
      .query("collections")
      .withIndex("by_owner", (q) => q.eq("ownerId", args.ownerId))
      .take(MAX_COLLECTIONS);
    if (existing.length >= MAX_COLLECTIONS)
      throw new ConvexError(`An account can have at most ${MAX_COLLECTIONS} collections.`);
    const first = args.steps[0];
    if (first === undefined || args.steps.length > MAX_COLLECTION_ITEMS) throw new ConvexError("A tour needs steps.");
    if (!isTourArea(args.area)) throw new ConvexError("That isn't one of the library's areas.");
    const key = repoKey(first.step.owner, first.step.repo);
    if (args.steps.some((s) => repoKey(s.step.owner, s.step.repo) !== key)) {
      throw new ConvexError("A tour stays in one repository.");
    }
    const fields = { visibility: "public" as const, removedAt: null, heldAt: null };
    const collectionId = await ctx.db.insert("collections", {
      ownerId: args.ownerId,
      title: args.title,
      slug,
      description: args.description,
      // Counted up by the collectionItems trigger as the steps go in.
      itemCount: 0,
      listed: isListed(fields),
      isTour: true,
      tourRepo: { owner: first.step.owner, repo: first.step.repo, repoKey: key },
      staffPickAt: args.staffPickAt,
      area: args.area,
      ...fields,
    });
    // No mention notifications: the notes quote code, where `@` is a decorator, not a person.
    for (const s of args.steps) {
      await ctx.db.insert("collectionItems", {
        collectionId,
        item: { kind: "file", step: s.step },
        note: cleanText(s.note, MAX_TOUR_NOTE, "Notes"),
        position: await appendPosition(ctx, collectionId),
      });
    }
    return true;
  },
});
