import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import {
  decodeTourProgress,
  encodeTourProgress,
  isTourStepPath,
  parseStepLink,
  parseStepNumber,
  segmentState,
  STEP_TITLE_MAX,
  stepLabel,
  stepTitle,
  swipeDirection,
  tourStepUrl,
} from "@/lib/tours";
import { asUser, drain, lines, makeUser, SHA, setup, stubGitHub, type T } from "./helpers";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const HEAD = "b".repeat(40);

/** A fake GitHub with acme/lib public (branch `main` at HEAD), acme/secret private. */
function github() {
  const calls = stubGitHub(
    { "acme/lib/src/a.ts": lines(40), "acme/lib/src/b.ts": lines(10), "other/app/x.ts": lines(5) },
    ["acme/secret"],
  );
  const inner = globalThis.fetch;
  vi.stubGlobal("fetch", async (input: string | URL) => {
    const url = String(input);
    if (url === "https://api.github.com/repos/acme/lib/commits/main") return Response.json({ sha: HEAD });
    if (url.endsWith("/commits/gone")) return new Response("", { status: 404 });
    return inner(input);
  });
  return calls;
}

async function tour(t: T, userId: Id<"users">, visibility: "public" | "private" = "public", title = "How lib works") {
  return await asUser(t, userId).mutation(api.collections.create, {
    title,
    description: null,
    visibility,
    isTour: true,
  });
}

async function add(
  t: T,
  userId: Id<"users">,
  collectionId: Id<"collections">,
  link: string,
  note: string | null = null,
) {
  return await asUser(t, userId).action(api.tours.addStep, { collectionId, link, note });
}

describe("step links", () => {
  it("reads GitHub and reader links, and nothing else", () => {
    expect(parseStepLink("https://github.com/acme/lib/blob/main/src/a.ts#L3-L9")).toEqual({
      owner: "acme",
      repo: "lib",
      ref: "main",
      path: "src/a.ts",
      range: { start: 3, end: 9 },
    });
    expect(parseStepLink(`https://openhub.dev/repos/acme/lib/blob/${SHA}/src/a.ts#L4`)).toMatchObject({
      ref: SHA,
      range: { start: 4, end: 4 },
    });
    expect(parseStepLink("/repos/acme/lib/blob/main/src/b.ts")).toMatchObject({ path: "src/b.ts", range: null });
    expect(parseStepLink("/repos/acme/lib/tree/main/src")).toBeNull();
    expect(parseStepLink("https://github.com/acme/lib")).toBeNull();
    expect(parseStepLink("javascript:alert(1)")).toBeNull();
    expect(parseStepLink("  ")).toBeNull();
  });

  it("numbers steps from 1", () => {
    expect(parseStepNumber("1")).toBe(1);
    expect(parseStepNumber("0")).toBeNull();
    expect(parseStepNumber("01")).toBeNull();
    expect(parseStepNumber("2.5")).toBeNull();
    expect(tourStepUrl("ana", "how-lib-works", 3)).toBe("/u/ana/c/how-lib-works/tour/3");
    expect(isTourStepPath(tourStepUrl("ana", "how-lib-works", 3))).toBe(true);
    expect(isTourStepPath("/u/ana/c/how-lib-works")).toBe(false);
    expect(isTourStepPath("/u/ana")).toBe(false);
    expect(isTourStepPath("/u/ana/c/tour")).toBe(false);
  });
});

describe("step titles", () => {
  it("takes the note's first sentence without markdown marks", () => {
    expect(stepTitle(null)).toBeNull();
    expect(stepTitle("   ")).toBeNull();
    expect(stepTitle("The **main** loop. It dispatches each opcode.")).toBe("The main loop.");
    expect(stepTitle("Why `luaV_execute` is _one_ big switch? Read on.")).toBe("Why luaV_execute is one big switch?");
    expect(stepTitle("Names like lua_State and `__init__` keep their underscores")).toBe(
      "Names like lua_State and __init__ keep their underscores",
    );
    expect(stepTitle("First paragraph\n\nSecond paragraph.")).toBe("First paragraph");
    expect(stepTitle("A [link](https://example.com) here.")).toBe("A link here.");
    expect(stepTitle("Version 2.0 is out")).toBe("Version 2.0 is out");
  });

  it("caps long sentences at a word, with an ellipsis", () => {
    const long = stepTitle("word ".repeat(40))!;
    expect(long.length).toBeLessThanOrEqual(STEP_TITLE_MAX);
    expect(long.endsWith("word…")).toBe(true);
    const unbroken = stepTitle("x".repeat(200))!;
    expect(unbroken).toHaveLength(STEP_TITLE_MAX);
  });

  it("labels file steps by path and lines", () => {
    expect(stepLabel({ path: "a.c", startLine: 3, endLine: 9 })).toBe("a.c:3–9");
    expect(stepLabel({ path: "a.c", startLine: 4, endLine: 4 })).toBe("a.c:4");
    expect(stepLabel({ path: "a.c", startLine: null, endLine: null })).toBe("a.c");
  });
});

describe("tour progress", () => {
  it("stores visited steps as runs and reads them back", () => {
    const visited = new Set([1, 2, 3, 5, 9, 10]);
    const raw = encodeTourProgress({ last: 5, visited });
    expect(raw).toBe("5|1-3,5,9-10");
    expect(decodeTourProgress(raw, 10)).toEqual({ last: 5, visited });
    expect(encodeTourProgress({ last: null, visited: new Set() })).toBe("|");
    expect(decodeTourProgress("|", 3)).toEqual({ last: null, visited: new Set() });
  });

  it("drops steps a tour no longer has and anything unreadable", () => {
    expect(decodeTourProgress("9|1-3,8-12", 9)).toEqual({ last: 9, visited: new Set([1, 2, 3, 8, 9]) });
    expect(decodeTourProgress("12|1-2", 5)).toEqual({ last: null, visited: new Set([1, 2]) });
    expect(decodeTourProgress("x|a,-3,0-2,4", 5)).toEqual({ last: null, visited: new Set([1, 2, 4]) });
    expect(decodeTourProgress(null, 5)).toEqual({ last: null, visited: new Set() });
    expect(decodeTourProgress("{}", 5)).toEqual({ last: null, visited: new Set() });
  });

  it("reads a sideways swipe as Next or Back, and anything else as nothing", () => {
    expect(swipeDirection(-80, 10)).toBe(-1);
    expect(swipeDirection(90, -20)).toBe(1);
    expect(swipeDirection(-60, 0)).toBe(0);
    expect(swipeDirection(-100, 70)).toBe(0);
    expect(swipeDirection(5, 200)).toBe(0);
  });

  it("tells done, current, visited and ahead steps apart", () => {
    const visited = new Set([1, 2, 6]);
    expect([1, 2, 3, 4, 5, 6, 7].map((k) => segmentState(k, 4, visited))).toEqual([
      "done",
      "done",
      "ahead",
      "current",
      "ahead",
      "visited",
      "ahead",
    ]);
  });
});

describe("tours", () => {
  it("pins file steps to a commit and keeps them in order", async () => {
    const t = setup();
    github();
    const ana = await makeUser(t, { login: "ana" });
    const c = await tour(t, ana);
    const first = await add(t, ana, c._id, "https://github.com/acme/lib/blob/main/src/a.ts#L3-L9", "Start here.");
    await add(t, ana, c._id, `/repos/acme/lib/blob/${SHA}/src/b.ts`);
    await drain(t);

    const one = await t.query(api.tours.step, { login: "ana", slug: c.slug, n: 1 });
    expect(one?.count).toBe(2);
    expect(one?.tour).toMatchObject({ isTour: true, tourRepo: { owner: "acme", repo: "lib" } });
    expect(one?.item.note).toBe("Start here.");
    // A branch is pinned to the commit it pointed at.
    expect(one?.item.entry).toEqual({
      kind: "file",
      step: {
        provider: "github",
        owner: "acme",
        repo: "lib",
        commitSha: HEAD,
        ref: "main",
        path: "src/a.ts",
        startLine: 3,
        endLine: 9,
      },
    });
    const two = await t.query(api.tours.step, { login: "ana", slug: c.slug, n: 2 });
    expect(two?.item.entry).toMatchObject({
      kind: "file",
      step: { commitSha: SHA, path: "src/b.ts", startLine: null },
    });
    expect(await t.query(api.tours.step, { login: "ana", slug: c.slug, n: 3 })).toBeNull();

    // Moving the first step to the end renumbers them.
    await asUser(t, ana).mutation(api.collections.moveItem, { itemId: first, beforeId: null });
    const moved = await t.query(api.tours.step, { login: "ana", slug: c.slug, n: 2 });
    expect(moved?.item._id).toBe(first);
  });

  it("returns an outline of every step with its file and a title from its note", async () => {
    const t = setup();
    github();
    const ana = await makeUser(t, { login: "ana" });
    const c = await tour(t, ana);
    await add(t, ana, c._id, "https://github.com/acme/lib/blob/main/src/a.ts#L3-L9", "Start *here*. Then read on.");
    await add(t, ana, c._id, `/repos/acme/lib/blob/${SHA}/src/b.ts`);
    await add(t, ana, c._id, "https://github.com/acme/lib/blob/main/src/a.ts#L7", "The `lua_State` struct");
    await drain(t);

    const two = await t.query(api.tours.step, { login: "ana", slug: c.slug, n: 2 });
    expect(two?.outline).toEqual([
      { kind: "file", label: "src/a.ts:3–9", title: "Start here." },
      { kind: "file", label: "src/b.ts", title: null },
      { kind: "file", label: "src/a.ts:7", title: "The lua_State struct" },
    ]);
    expect(two?.outline).toHaveLength(two!.count);
  });

  it("lets only the owner reorder steps or edit their notes", async () => {
    const t = setup();
    github();
    const ana = await makeUser(t, { login: "ana" });
    const ben = await makeUser(t, { login: "ben" });
    const c = await tour(t, ana);
    const first = await add(t, ana, c._id, "https://github.com/acme/lib/blob/main/src/a.ts#L3-L9", "One.");
    const second = await add(t, ana, c._id, "https://github.com/acme/lib/blob/main/src/b.ts", "Two.");
    await drain(t);
    await expect(
      asUser(t, ben).mutation(api.collections.moveItem, { itemId: second, beforeId: first }),
    ).rejects.toThrow();
    await expect(
      asUser(t, ben).mutation(api.collections.setItemNote, { itemId: first, note: "Mine." }),
    ).rejects.toThrow();
    await asUser(t, ana).mutation(api.collections.moveItem, { itemId: second, beforeId: first });
    await asUser(t, ana).mutation(api.collections.setItemNote, { itemId: first, note: "Now second." });
    const one = await t.query(api.tours.step, { login: "ana", slug: c.slug, n: 1 });
    expect(one?.item._id).toBe(second);
    expect(one?.outline.map((o) => o.title)).toEqual(["Two.", "Now second."]);
  });

  it("takes only existing files and lines of one public repository", async () => {
    const t = setup();
    github();
    const ana = await makeUser(t, { login: "ana" });
    const ben = await makeUser(t, { login: "ben" });
    const c = await tour(t, ana);
    await expect(add(t, ana, c._id, `https://github.com/acme/secret/blob/${SHA}/a.ts`)).rejects.toThrow(
      "Only files from public repositories",
    );
    await expect(add(t, ana, c._id, "https://github.com/acme/lib/blob/gone/src/a.ts")).rejects.toThrow(
      "no branch or tag called gone",
    );
    await expect(add(t, ana, c._id, `https://github.com/acme/lib/blob/${SHA}/src/a.ts#L39-L41`)).rejects.toThrow(
      "Those lines aren't in the file",
    );
    await expect(add(t, ana, c._id, `https://github.com/acme/lib/blob/${SHA}/missing.ts`)).rejects.toThrow(
      "isn't available",
    );
    await expect(add(t, ana, c._id, "a file please")).rejects.toThrow("Paste a link");
    // Nothing failed half-way: still no repository.
    expect(await t.query(api.tours.step, { login: "ana", slug: c.slug, n: 1 })).toBeNull();

    await add(t, ana, c._id, `https://github.com/acme/lib/blob/${SHA}/src/a.ts`);
    await expect(add(t, ana, c._id, `https://github.com/other/app/blob/${SHA}/x.ts`)).rejects.toThrow(
      "stays in one repository",
    );
    // Only the owner adds steps, and only to a tour.
    await expect(add(t, ben, c._id, `https://github.com/acme/lib/blob/${SHA}/src/b.ts`)).rejects.toThrow(
      "doesn't exist",
    );
    const plain = await asUser(t, ana).mutation(api.collections.create, {
      title: "Plain",
      description: null,
      visibility: "public",
    });
    await expect(add(t, ana, plain._id, `https://github.com/acme/lib/blob/${SHA}/src/b.ts`)).rejects.toThrow(
      "only be added to a tour",
    );
  });

  it("hides private and held tours from others, and lists public ones on the repository", async () => {
    const t = setup();
    github();
    const ana = await makeUser(t, { login: "ana" });
    const ben = await makeUser(t, { login: "ben" });
    const open = await tour(t, ana, "public", "Open");
    const closed = await tour(t, ana, "private", "Closed");
    for (const c of [open, closed]) await add(t, ana, c._id, `https://github.com/acme/lib/blob/${SHA}/src/a.ts`);
    await drain(t);

    expect(await asUser(t, ben).query(api.tours.step, { login: "ana", slug: closed.slug, n: 1 })).toBeNull();
    expect(await asUser(t, ana).query(api.tours.step, { login: "ana", slug: closed.slug, n: 1 })).not.toBeNull();
    const listed = await t.query(api.tours.forRepo, { owner: "ACME", repo: "lib" });
    expect(listed.map((x) => x.title)).toEqual(["Open"]);

    // A moderator's hold hides it from everyone but its owner.
    await t.run((ctx) => ctx.db.patch(open._id, { heldAt: Date.now(), listed: false }));
    expect(await asUser(t, ben).query(api.tours.step, { login: "ana", slug: open.slug, n: 1 })).toBeNull();
    expect(await asUser(t, ana).query(api.tours.step, { login: "ana", slug: open.slug, n: 1 })).not.toBeNull();
    expect(await t.query(api.tours.forRepo, { owner: "acme", repo: "lib" })).toEqual([]);

    // A collection that isn't a tour has no steps.
    const plain = await asUser(t, ana).mutation(api.collections.create, {
      title: "Plain",
      description: null,
      visibility: "public",
    });
    expect(await t.query(api.tours.step, { login: "ana", slug: plain.slug, n: 1 })).toBeNull();
  });

  it("lets admins pick public tours for Explore", async () => {
    const t = setup();
    github();
    const ana = await makeUser(t, { login: "ana" });
    const admin = await makeUser(t, { login: "root", role: "admin" });
    const open = await tour(t, ana, "public", "Open");
    const closed = await tour(t, ana, "private", "Closed");
    const plain = await asUser(t, ana).mutation(api.collections.create, {
      title: "Plain",
      description: null,
      visibility: "public",
    });

    await expect(
      asUser(t, ana).mutation(api.tours.setStaffPick, { collectionId: open._id, picked: true }),
    ).rejects.toThrow("don't have access");
    for (const c of [closed, plain]) {
      await expect(
        asUser(t, admin).mutation(api.tours.setStaffPick, { collectionId: c._id, picked: true }),
      ).rejects.toThrow("Only a public tour");
    }
    await asUser(t, admin).mutation(api.tours.setStaffPick, { collectionId: open._id, picked: true });
    expect((await t.query(api.tours.staffPicks, {})).map((x) => x.title)).toEqual(["Open"]);
    expect((await t.query(api.collections.get, { login: "ana", slug: open.slug }))?.staffPick).toBe(true);

    // Made private, it leaves Explore; a suspended owner's tours do too.
    await asUser(t, ana).mutation(api.collections.edit, {
      collectionId: open._id,
      title: "Open",
      description: null,
      visibility: "private",
    });
    expect(await t.query(api.tours.staffPicks, {})).toEqual([]);
    await asUser(t, ana).mutation(api.collections.edit, {
      collectionId: open._id,
      title: "Open",
      description: null,
      visibility: "public",
    });
    expect(await t.query(api.tours.staffPicks, {})).toHaveLength(1);
    await t.run((ctx) => ctx.db.patch(ana, { suspendedAt: Date.now() }));
    expect(await t.query(api.tours.staffPicks, {})).toEqual([]);

    await asUser(t, admin).mutation(api.tours.setStaffPick, { collectionId: open._id, picked: false });
    await t.run((ctx) => ctx.db.patch(ana, { suspendedAt: null }));
    expect(await t.query(api.tours.staffPicks, {})).toEqual([]);
  });

  it("allows long notes in tours and keeps file steps to tours", async () => {
    const t = setup();
    github();
    const ana = await makeUser(t, { login: "ana" });
    const c = await tour(t, ana);
    const item = await add(t, ana, c._id, `https://github.com/acme/lib/blob/${SHA}/src/a.ts`);
    await asUser(t, ana).mutation(api.collections.setItemNote, { itemId: item, note: "x".repeat(1500) });
    await expect(
      asUser(t, ana).mutation(api.collections.setItemNote, { itemId: item, note: "x".repeat(2001) }),
    ).rejects.toThrow("at most 2000");
    await expect(
      asUser(t, ana).mutation(api.collections.edit, {
        collectionId: c._id,
        title: "Not a tour",
        description: null,
        visibility: "public",
        isTour: false,
      }),
    ).rejects.toThrow("Remove its file steps first");
    // With its last file step gone, the tour can be about another repository.
    await asUser(t, ana).mutation(api.collections.removeItem, { itemId: item });
    await add(t, ana, c._id, `https://github.com/other/app/blob/${SHA}/x.ts`);
    expect((await t.query(api.collections.get, { login: "ana", slug: c.slug }))?.tourRepo).toEqual({
      owner: "other",
      repo: "app",
    });
  });
});
