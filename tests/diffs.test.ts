import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import {
  composeSearch,
  formatChangeParam,
  parseChangeParam,
  parseCompareInput,
  parseGitHubChangeUrl,
  parsePatch,
} from "@/lib/source";
import { asUser, makeUser, setup, stubGitHub, type T } from "./helpers";

const A = "a".repeat(40);
const B = "b".repeat(40);
const PATCH = "@@ -1,3 +1,3 @@\n line 1\n-line 2\n+line two\n line 3";

describe("change links and patches", () => {
  it("parses commit and compare links", () => {
    expect(parseGitHubChangeUrl(`https://github.com/acme/lib/commit/${A}`)).toEqual({
      owner: "acme",
      repo: "lib",
      base: null,
      head: A,
      fork: null,
    });
    expect(parseGitHubChangeUrl("https://github.com/acme/lib/compare/v1.0...release/2.0")).toEqual({
      owner: "acme",
      repo: "lib",
      base: "v1.0",
      head: "release/2.0",
      fork: null,
    });
    expect(parseGitHubChangeUrl("https://github.com/acme/lib/pull/3")).toBeNull();
    expect(parseGitHubChangeUrl("https://github.com/acme/lib/compare/main...ben:lib-fork:fix")).toEqual({
      owner: "acme",
      repo: "lib",
      base: "main",
      head: "fix",
      fork: { owner: "ben", repo: "lib-fork" },
    });
  });

  it("reads Write's Compare form, forks included", () => {
    expect(parseCompareInput("acme/lib", "main", "feature")).toEqual({
      owner: "acme",
      repo: "lib",
      base: "main",
      head: "feature",
      fork: null,
    });
    expect(parseCompareInput("https://github.com/acme/lib/tree/main", "v1.0", "ben:fix")).toMatchObject({
      owner: "acme",
      repo: "lib",
      head: "fix",
      fork: { owner: "ben", repo: "lib" },
    });
    // The base repository's own owner isn't a fork.
    expect(parseCompareInput("acme/lib", "main", "acme:fix")!.fork).toBeNull();
    expect(parseCompareInput("acme", "main", "fix")).toBeNull();
    expect(parseCompareInput("acme/lib", "main", "a b")).toBeNull();
    expect(parseCompareInput("acme/lib", "main", "x:y:z:w")).toBeNull();

    const pinned = { owner: "acme", repo: "lib", base: A, head: B, fork: { owner: "ben", repo: "lib-fork" } };
    expect(parseChangeParam(formatChangeParam(pinned))).toEqual(pinned);
  });

  it("carries a pinned change through Write's address", () => {
    const change = formatChangeParam({ owner: "acme", repo: "lib", base: A, head: B });
    expect(parseChangeParam(change)).toEqual({ owner: "acme", repo: "lib", base: A, head: B, fork: null });
    // Only full commits: a branch could move under the post.
    expect(parseChangeParam("acme/lib/main")).toBeNull();
    expect(parseChangeParam(`acme/lib/v1...${B}`)).toBeNull();
    const search = new URLSearchParams(composeSearch({ parts: [[]], change, file: "src/a.ts", quote: "p1" }));
    expect(search.get("change")).toBe(change);
    expect(search.get("file")).toBe("src/a.ts");
    expect(new URLSearchParams(composeSearch({ parts: [[]], change, file: null })).has("change")).toBe(false);
    // Each part of a thread keeps its own change.
    const both = new URLSearchParams(composeSearch({ parts: [[], []], changes: [null, { change, file: "src/b.ts" }] }));
    expect([both.has("change"), both.get("change1"), both.get("file1")]).toEqual([false, change, "src/b.ts"]);
  });

  it("numbers a patch's lines", () => {
    expect(parsePatch(PATCH)).toEqual([
      { kind: "hunk", text: "@@ -1,3 +1,3 @@" },
      { kind: "same", text: "line 1", oldLine: 1, newLine: 1 },
      { kind: "del", text: "line 2", oldLine: 2, newLine: null },
      { kind: "add", text: "line two", oldLine: null, newLine: 2 },
      { kind: "same", text: "line 3", oldLine: 3, newLine: 3 },
    ]);
  });
});

describe("diff posts", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    stubGitHub(
      {},
      ["acme/secret", "dee/lib"],
      {},
      {
        [`acme/lib/${B}`]: [{ filename: "src/a.ts", additions: 1, deletions: 1, patch: PATCH }],
        [`acme/lib/${A}...${B}`]: [
          { filename: "src/a.ts", additions: 1, deletions: 1, patch: PATCH },
          { filename: "logo.png", additions: 0, deletions: 0 },
          {
            filename: "big.ts",
            additions: 400,
            deletions: 0,
            patch: ["@@ -0,0 +1,400 @@", ...Array.from({ length: 400 }, (_, i) => `+x${i}`)].join("\n"),
          },
        ],
        [`acme/secret/${B}`]: [{ filename: "src/a.ts", additions: 1, deletions: 1, patch: PATCH }],
        // A fork with the same name, and one renamed.
        [`acme/lib/${A}...ben:${B}`]: [{ filename: "src/a.ts", additions: 1, deletions: 1, patch: PATCH }],
        [`acme/lib/${A}...cy:lib-fork:${B}`]: [{ filename: "src/a.ts", additions: 1, deletions: 1, patch: PATCH }],
        [`acme/lib/${A}...dee:${B}`]: [{ filename: "src/a.ts", additions: 1, deletions: 1, patch: PATCH }],
      },
    );
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const publish = (
    t: T,
    as: Id<"users">,
    diff: { repo?: string; base?: string | null; path?: string; section?: { start: number; end: number } } = {},
  ) =>
    asUser(t, as).action(api.posts.publish, {
      body: "This change",
      sources: [],
      replyToId: null,
      quoteOfId: null,
      diff: {
        owner: "acme",
        repo: diff.repo ?? "lib",
        baseSha: diff.base ?? null,
        headSha: B,
        path: diff.path ?? "src/a.ts",
        ...(diff.section ? { section: diff.section } : {}),
      },
    });

  it("fetches a commit's and a compare's file", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const fromCommit = await publish(t, ana);
    const post = await t.query(api.posts.get, { postId: fromCommit });
    expect(post!.diff).toMatchObject({ owner: "acme", repo: "lib", baseSha: null, headSha: B, path: "src/a.ts" });
    expect(post!.diff!.patch).toBe(PATCH);
    expect(post!.sources).toEqual([]);

    const fromCompare = await publish(t, ana, { base: A });
    expect((await t.query(api.posts.get, { postId: fromCompare }))!.diff!.baseSha).toBe(A);
    const repoPosts = await t.query(api.posts.byRepo, {
      owner: "acme",
      repo: "lib",
      paginationOpts: { numItems: 10, cursor: null },
    });
    expect(repoPosts.page).toHaveLength(2);
  });

  it("compares with a fork's commit, and refuses a private fork", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const fromFork = (fork: { owner: string; repo: string }) =>
      asUser(t, ana).action(api.posts.publish, {
        body: "From a fork",
        sources: [],
        replyToId: null,
        quoteOfId: null,
        diff: { owner: "acme", repo: "lib", baseSha: A, headSha: B, path: "src/a.ts", fork },
      });
    const same = await fromFork({ owner: "ben", repo: "lib" });
    expect((await t.query(api.posts.get, { postId: same }))!.diff).toMatchObject({
      owner: "acme",
      repo: "lib",
      fork: { owner: "ben", repo: "lib" },
    });
    const renamed = await fromFork({ owner: "cy", repo: "lib-fork" });
    expect((await t.query(api.posts.get, { postId: renamed }))!.diff!.fork).toEqual({ owner: "cy", repo: "lib-fork" });
    await expect(fromFork({ owner: "dee", repo: "lib" })).rejects.toThrow(/Only public repositories/);
  });

  it("refuses a missing file, a binary file, a private repository and a long change", async () => {
    const t = setup();
    const ana = await makeUser(t);
    await expect(publish(t, ana, { path: "nope.ts" })).rejects.toThrow(/isn't part of the change/);
    await expect(publish(t, ana, { base: A, path: "logo.png" })).rejects.toThrow(/can't be shown as text/);
    await expect(publish(t, ana, { base: A, path: "big.ts" })).rejects.toThrow(/300 lines at most/);
    await expect(publish(t, ana, { repo: "secret" })).rejects.toThrow(/Only public repositories/);
    await expect(
      asUser(t, ana).action(api.posts.publish, {
        body: "Short",
        sources: [],
        replyToId: null,
        quoteOfId: null,
        diff: { owner: "acme", repo: "lib", baseSha: null, headSha: "main", path: "src/a.ts" },
      }),
    ).rejects.toThrow(/full commit SHAs/);
  });

  it("posts a section of a change, cut from the patch it fetches, even of a long change", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const id = await publish(t, ana, { base: A, path: "big.ts", section: { start: 10, end: 14 } });
    const diff = (await t.query(api.posts.get, { postId: id }))!.diff!;
    expect(diff.section).toEqual({ start: 10, end: 14 });
    expect(diff.patch).toBe(["@@ -0,0 +10,5 @@", "+x9", "+x10", "+x11", "+x12", "+x13"].join("\n"));
    expect(diff.additions).toBe(5);
    expect(diff.deletions).toBe(0);
    // Outside the patch, too long, or reversed: refused.
    await expect(publish(t, ana, { base: A, path: "big.ts", section: { start: 399, end: 402 } })).rejects.toThrow(
      /added or removed line/,
    );
    await expect(publish(t, ana, { base: A, path: "big.ts", section: { start: 1, end: 400 } })).rejects.toThrow(
      /Invalid section/,
    );
    await expect(publish(t, ana, { base: A, path: "big.ts", section: { start: 5, end: 2 } })).rejects.toThrow(
      /Invalid section/,
    );
  });
});
