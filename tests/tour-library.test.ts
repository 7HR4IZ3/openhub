import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "@/convex/_generated/api";
import { seedProblems } from "@/convex/tourSeed";
import { TOUR_SEED } from "@/convex/tourSeedData";
import { MAX_COLLECTION_DESCRIPTION, MAX_COLLECTION_TITLE, slugify } from "@/lib/source";
import { isTourArea, MAX_STAFF_PICKS, TOUR_AREAS, TOUR_LIBRARY_PAGE, tourAreaLabel } from "@/lib/tours";
import { asUser, lines, makeUser, setup, stubGitHub, type T } from "./helpers";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

/** A fake GitHub holding every file the seed tours step through, long enough for their ranges. */
function seedGitHub(privateRepos: string[] = [], shorten: string | null = null) {
  const files: Record<string, string> = {};
  for (const tour of TOUR_SEED) {
    for (const s of tour.steps) {
      const key = `${tour.owner}/${tour.repo}/${s.path}`;
      const need = Math.max(s.endLine ?? 10, files[key] ? files[key].split("\n").length : 0);
      files[key] = lines(need);
    }
  }
  if (shorten) files[shorten] = lines(1);
  return stubGitHub(files, privateRepos);
}

const page = (area: string | null, cursor: string | null = null, numItems = TOUR_LIBRARY_PAGE) => ({
  area,
  paginationOpts: { numItems, cursor },
});

async function seed(t: T, login = "ana") {
  return await t.action(internal.tourSeed.run, { login });
}

describe("seed tours", () => {
  it("are fifty well-formed tours across every area", () => {
    expect(TOUR_SEED).toHaveLength(50);
    const slugs = TOUR_SEED.map((x) => slugify(x.title));
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const tour of TOUR_SEED) {
      expect(seedProblems(tour), tour.title).toEqual([]);
      expect(tour.title.length).toBeLessThanOrEqual(MAX_COLLECTION_TITLE);
      expect(tour.description.length).toBeLessThanOrEqual(MAX_COLLECTION_DESCRIPTION);
      expect(tour.commitSha).toMatch(/^[0-9a-f]{40}$/);
      expect(tour.ref.length).toBeGreaterThan(0);
      expect(tour.steps.length).toBeGreaterThanOrEqual(5);
      for (const s of tour.steps) {
        expect(s.path).not.toMatch(/^\/|(^|\/)\.\.?(\/|$)/);
        expect(s.note.length).toBeGreaterThanOrEqual(40);
      }
    }
    for (const area of TOUR_AREAS) {
      expect(TOUR_SEED.filter((x) => x.area === area.slug).length, area.slug).toBeGreaterThanOrEqual(4);
    }
    // Explore shows the first twelve, so they should not all be one kind of code.
    expect(new Set(TOUR_SEED.slice(0, MAX_STAFF_PICKS).map((x) => x.area)).size).toBeGreaterThanOrEqual(8);
  });

  it("knows the library's areas", () => {
    expect(isTourArea("databases")).toBe(true);
    expect(isTourArea("Databases")).toBe(false);
    expect(isTourArea(null)).toBe(false);
    expect(tourAreaLabel("ml")).toBe("Machine learning");
    expect(tourAreaLabel("nope")).toBeNull();
  });

  it("finds problems without the network", () => {
    const base = TOUR_SEED[0]!;
    expect(seedProblems({ ...base, commitSha: "abc" })).toContain("the commit isn't a full SHA");
    expect(seedProblems({ ...base, area: "cooking" as never })).toContain('"cooking" isn\'t an area');
    const bad = { ...base.steps[0]!, startLine: 9, endLine: 3 };
    expect(seedProblems({ ...base, steps: [bad] })).toContain(`${bad.path} has a bad range`);
    expect(seedProblems({ ...base, steps: [] })).toContain("it has no steps or too many");
  });
});

describe("seeding the library", () => {
  it("stores every tour once, public, in order, and reads them back", async () => {
    const t = setup();
    const calls = seedGitHub();
    const ana = await makeUser(t, { login: "Ana" });

    const first = await seed(t, "ana");
    expect(first.failed).toEqual([]);
    expect(first.created).toHaveLength(50);

    // Explore's staff picks are the first twelve, in the file's order.
    const picks = await t.query(api.tours.staffPicks, {});
    expect(picks.map((x) => x.title)).toEqual(TOUR_SEED.slice(0, MAX_STAFF_PICKS).map((x) => x.title));
    expect(picks[0]).toMatchObject({
      owner: { login: "Ana" },
      area: TOUR_SEED[0]!.area,
      tourRepo: { owner: TOUR_SEED[0]!.owner, repo: TOUR_SEED[0]!.repo },
      itemCount: TOUR_SEED[0]!.steps.length,
    });

    // The library pages through all of them, signed out.
    const one = await t.query(api.tours.library, page(null));
    expect(one.page.map((x) => x.title)).toEqual(TOUR_SEED.slice(0, TOUR_LIBRARY_PAGE).map((x) => x.title));
    const two = await t.query(api.tours.library, page(null, one.continueCursor, 100));
    expect(two.page).toHaveLength(50 - TOUR_LIBRARY_PAGE);
    expect(two.isDone).toBe(true);

    // One area at a time.
    const dbs = await t.query(api.tours.library, page("databases", null, 100));
    expect(dbs.page.map((x) => x.title)).toEqual(TOUR_SEED.filter((x) => x.area === "databases").map((x) => x.title));
    // An unknown area reads as all of them.
    expect((await t.query(api.tours.library, page("cooking", null, 100))).page).toHaveLength(50);

    // Steps are pinned file steps, readable in the tour reader.
    const slug = slugify(TOUR_SEED[0]!.title);
    const step = await t.query(api.tours.step, { login: "ana", slug, n: 1 });
    expect(step?.count).toBe(TOUR_SEED[0]!.steps.length);
    expect(step?.item.note).toBe(TOUR_SEED[0]!.steps[0]!.note);
    expect(step?.item).toMatchObject({
      entry: { kind: "file", step: { commitSha: TOUR_SEED[0]!.commitSha, path: TOUR_SEED[0]!.steps[0]!.path } },
    });

    // Running it again changes nothing and fetches nothing.
    const fetched = calls.length;
    const again = await seed(t, "ana");
    expect(again).toEqual({ created: [], skipped: first.created, failed: [] });
    expect(calls.length).toBe(fetched);
    const count = await t.run(
      async (ctx) =>
        (
          await ctx.db
            .query("collections")
            .withIndex("by_owner", (q) => q.eq("ownerId", ana))
            .collect()
        ).length,
    );
    expect(count).toBe(50);
  });

  it("skips a private repository and a file that is too short, and stores the rest", async () => {
    const t = setup();
    const gone = TOUR_SEED[0]!;
    const short = TOUR_SEED[1]!;
    seedGitHub([`${gone.owner}/${gone.repo}`], `${short.owner}/${short.repo}/${short.steps.at(-1)!.path}`);
    await makeUser(t, { login: "ana" });

    const out = await seed(t);
    expect(out.created).toHaveLength(48);
    expect(out.failed.map((f) => f.slug)).toEqual([slugify(gone.title), slugify(short.title)]);
    expect(out.failed[0]!.reason).toContain("isn't a public repository");
    expect(out.failed[1]!.reason).toContain("is shorter than line");
    const all = await t.query(api.tours.library, page(null, null, 100));
    expect(all.page.map((x) => x.title)).not.toContain(gone.title);
  });

  it("needs an account that has signed in", async () => {
    const t = setup();
    seedGitHub();
    await expect(seed(t, "nobody")).rejects.toThrow("Sign in once");
  });
});

describe("the library", () => {
  it("lists public tours only, picks first, and lets admins file tours under an area", async () => {
    const t = setup();
    seedGitHub();
    await makeUser(t, { login: "ana" });
    const ben = await makeUser(t, { login: "ben" });
    const admin = await makeUser(t, { login: "root", role: "admin" });
    const make = (title: string, visibility: "public" | "private") =>
      asUser(t, ben).mutation(api.collections.create, { title, description: null, visibility, isTour: true });
    const open = await make("Ben's walk", "public");
    await make("Ben's notes", "private");
    await asUser(t, ben).mutation(api.collections.create, {
      title: "Not a tour",
      description: null,
      visibility: "public",
    });
    await seed(t);

    const all = (await t.query(api.tours.library, page(null, null, 100))).page.map((x) => x.title);
    expect(all).toHaveLength(51);
    expect(all.at(-1)).toBe("Ben's walk");
    expect(all).not.toContain("Ben's notes");
    expect(all).not.toContain("Not a tour");

    await expect(asUser(t, ben).mutation(api.tours.setArea, { collectionId: open._id, area: "web" })).rejects.toThrow(
      "don't have access",
    );
    await expect(
      asUser(t, admin).mutation(api.tours.setArea, { collectionId: open._id, area: "cooking" }),
    ).rejects.toThrow("isn't one of the library's areas");
    await asUser(t, admin).mutation(api.tours.setArea, { collectionId: open._id, area: "web" });
    const web = (await t.query(api.tours.library, page("web", null, 100))).page;
    expect(web.at(-1)).toMatchObject({ title: "Ben's walk", area: "web" });

    // Made private, it leaves the library.
    await asUser(t, ben).mutation(api.collections.edit, {
      collectionId: open._id,
      title: "Ben's walk",
      description: null,
      visibility: "private",
    });
    expect((await t.query(api.tours.library, page("web", null, 100))).page.map((x) => x.title)).not.toContain(
      "Ben's walk",
    );
  });
});
