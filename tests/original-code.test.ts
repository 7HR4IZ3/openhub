import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/convex/_generated/api";
import {
  MAX_ORIGINAL_LINES,
  MAX_ORIGINAL_TITLE,
  normalizeOriginal,
  ORIGINAL_LANGUAGES,
  originalFromFile,
  originalProblem,
} from "@/lib/source";
import { asUser, drain, lines, makeUser, ref, setup, stubGitHub } from "./helpers";

const B = "b".repeat(40);
const HOUR = 60 * 60 * 1000;
const CODE = { title: "Debounce", language: "typescript", code: "export const x = 1;\nexport const y = 2;" };

describe("original code checks", () => {
  it("normalizes line endings, blank edges and the title", () => {
    expect(normalizeOriginal({ title: "  ", language: "go", code: "\r\n\nfunc a() {}\r\n\n" })).toEqual({
      title: null,
      language: "go",
      code: "func a() {}",
    });
    expect(normalizeOriginal({ title: " Hi ", language: "go", code: "  x\n" }).title).toBe("Hi");
    // Indentation on the first line is kept.
    expect(normalizeOriginal({ title: null, language: "go", code: "\n  x\n" }).code).toBe("  x");
  });

  it("refuses empty, unknown, long and oversized code", () => {
    expect(ORIGINAL_LANGUAGES[0]).toBe("text");
    expect(originalProblem(CODE)).toBeNull();
    expect(originalProblem({ ...CODE, code: "" })).toMatch(/code/i);
    expect(originalProblem({ ...CODE, language: "klingon" })).toMatch(/language/i);
    expect(originalProblem({ ...CODE, title: "x".repeat(MAX_ORIGINAL_TITLE + 1) })).toMatch(/title/i);
    expect(originalProblem({ ...CODE, code: lines(MAX_ORIGINAL_LINES) })).toBeNull();
    expect(originalProblem({ ...CODE, code: lines(MAX_ORIGINAL_LINES + 1) })).toMatch(/lines/i);
    expect(originalProblem({ ...CODE, code: "x".repeat(100_000) })).not.toBeNull();
  });
});

describe("original code from a file", () => {
  it("takes the name as title and the language from the extension", () => {
    expect(originalFromFile("retry.py", "def retry():\r\n    pass\r\n")).toEqual({
      title: "retry.py",
      language: "python",
      code: "def retry():\n    pass",
    });
    expect(originalFromFile("C:\\work\\notes.unknownext", "hi")).toMatchObject({
      title: "notes.unknownext",
      language: "text",
    });
    const long = originalFromFile(`${"x".repeat(100)}.go`, "package x");
    expect("title" in long && long.title!.length).toBe(MAX_ORIGINAL_TITLE);
    expect(originalFromFile("logo.png", "PNG\u0000\u0001")).toEqual({ error: expect.stringMatching(/isn't text/) });
    // Limits are checked as for typed code, so the field can say what is over.
    const big = originalFromFile("big.ts", lines(MAX_ORIGINAL_LINES + 5));
    expect("code" in big && originalProblem(big)).toMatch(/lines/);
  });
});

describe("posts with original code", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    stubGitHub({ "acme/lib/a.ts": lines(10) }, [], {}, {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const publish = (t: ReturnType<typeof setup>, as: Parameters<typeof asUser>[1], extra: object = {}) =>
    asUser(t, as).action(api.posts.publish, {
      body: "My helper",
      sources: [],
      replyToId: null,
      quoteOfId: null,
      original: { ...CODE, code: "\r\n" + CODE.code + "\r\n" },
      ...extra,
    });

  it("stores the code as written, labelled, and files it under no repository", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const postId = await publish(t, ana);
    await drain(t);
    const post = await t.query(api.posts.get, { postId });
    expect(post?.original).toEqual(CODE);
    expect(post?.sources).toEqual([]);
    const stored = await t.run((ctx) => ctx.db.get(postId));
    expect(stored?.repoKey).toBeNull();
    expect(stored?.searchText).toContain("Debounce");
    const refs = await t.run((ctx) => ctx.db.query("codeRefs").collect());
    expect(refs).toEqual([]);
  });

  it("refuses original code alongside a repository's, a change, or bad code", async () => {
    const t = setup();
    const ana = await makeUser(t);
    await expect(publish(t, ana, { sources: [ref("a.ts", 1, 2)] })).rejects.toThrow(/not both/);
    await expect(
      publish(t, ana, { diff: { owner: "acme", repo: "lib", baseSha: null, headSha: B, path: "a.ts" } }),
    ).rejects.toThrow(/not both/);
    await expect(publish(t, ana, { original: { ...CODE, language: "klingon" } })).rejects.toThrow(/language/i);
    await expect(publish(t, ana, { original: { ...CODE, code: "  \n " } })).rejects.toThrow(/code/i);
    expect(await t.run((ctx) => ctx.db.query("posts").collect())).toEqual([]);
  });

  it("carries original code through threads and scheduled posts", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const rootId = await asUser(t, ana).action(api.posts.publishThread, {
      parts: [
        { body: "Quoted", sources: [ref("a.ts", 1, 2)] },
        { body: "Mine", sources: [], original: CODE },
      ],
      quoteOfId: null,
    });
    const posts = await t.run((ctx) => ctx.db.query("posts").collect());
    expect(posts.map((p) => [p.body, p.sources?.length ?? 0, p.original?.title ?? null])).toEqual([
      ["Quoted", 1, null],
      ["Mine", 0, "Debounce"],
    ]);
    expect(posts[0]!._id).toBe(rootId);
    await expect(
      asUser(t, ana).action(api.posts.publishThread, {
        parts: [{ body: "Both", sources: [ref("a.ts", 1, 2)], original: CODE }],
        quoteOfId: null,
      }),
    ).rejects.toThrow(/Part 1 can have your own code/);

    await asUser(t, ana).mutation(api.scheduledPosts.create, {
      parts: [{ body: "Later", sources: [], original: CODE }],
      quoteOfId: null,
      question: false,
      poll: null,
      runAt: Date.now() + 2 * HOUR,
    });
    await expect(
      asUser(t, ana).mutation(api.scheduledPosts.create, {
        parts: [{ body: "Bad", sources: [], original: { ...CODE, language: "klingon" } }],
        quoteOfId: null,
        question: false,
        poll: null,
        runAt: Date.now() + 2 * HOUR,
      }),
    ).rejects.toThrow(/language/i);
    vi.advanceTimersByTime(2 * HOUR + 1000);
    await t.finishInProgressScheduledFunctions();
    const later = (await t.run((ctx) => ctx.db.query("posts").collect())).find((p) => p.body === "Later");
    expect(later?.original).toEqual(CODE);
  });
});
