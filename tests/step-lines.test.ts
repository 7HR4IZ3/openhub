import { beforeEach, describe, expect, test, vi } from "vitest";

vi.mock("server-only", () => ({}));

const github = vi.hoisted(() => {
  class GitHubError extends Error {
    constructor(
      message: string,
      readonly status: number,
      readonly kind: string,
    ) {
      super(message);
    }
  }
  return { getRepo: vi.fn(), getContents: vi.fn(), resolveCommit: vi.fn(), GitHubError };
});

// The route's GitHub calls, without the session and token plumbing behind them.
vi.mock("@/lib/github", () => github);

import { GET } from "@/app/api/repos/[owner]/[name]/lines/route";
import { STEP_PREVIEW_FILE_LINES, STEP_PREVIEW_RANGE_LINES, stepExcerpt } from "@/lib/tours";

const SHA = "a".repeat(40);
const numbered = (n: number) => Array.from({ length: n }, (_, i) => `line ${i + 1}`).join("\n") + "\n";

describe("stepExcerpt", () => {
  test("a range keeps its real line numbers", () => {
    expect(stepExcerpt(numbered(10), { start: 3, end: 5 })).toEqual({
      start: 3,
      end: 5,
      lineCount: 10,
      code: "line 3\nline 4\nline 5",
      more: 0,
    });
  });

  test("a range past the end is cut at the file's end, and one starting past it is null", () => {
    expect(stepExcerpt(numbered(10), { start: 8, end: 40 })).toMatchObject({ start: 8, end: 10, more: 0 });
    expect(stepExcerpt(numbered(10), { start: 11, end: 12 })).toBeNull();
  });

  test("long ranges and whole files are capped, saying how many lines are left", () => {
    const long = stepExcerpt(numbered(1000), { start: 100, end: 900 })!;
    expect(long.end).toBe(100 + STEP_PREVIEW_RANGE_LINES - 1);
    expect(long.more).toBe(900 - long.end);
    const whole = stepExcerpt(numbered(500), null)!;
    expect(whole).toMatchObject({ start: 1, end: STEP_PREVIEW_FILE_LINES, lineCount: 500 });
    expect(whole.more).toBe(500 - STEP_PREVIEW_FILE_LINES);
    expect(stepExcerpt(numbered(5), null)).toMatchObject({ start: 1, end: 5, more: 0 });
  });

  test("Windows line ends are read as lines", () => {
    expect(stepExcerpt("a\r\nb\r\nc", { start: 2, end: 3 })?.code).toBe("b\nc");
  });
});

function get(q: Record<string, string>, owner = "a", name = "b") {
  return GET(new Request(`http://localhost/api/repos/${owner}/${name}/lines?${new URLSearchParams(q)}`), {
    params: Promise.resolve({ owner, name }),
  });
}

describe("GET /api/repos/[owner]/[name]/lines", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    github.getRepo.mockResolvedValue({ owner: "a", name: "b", defaultBranch: "main", license: null });
    github.getContents.mockResolvedValue({ kind: "file", file: { path: "src/x.ts", text: numbered(30) } });
  });

  test("returns a step's lines at its commit", async () => {
    const res = await get({ path: "src/x.ts", sha: SHA, start: "4", end: "6" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      language: "typescript",
      commitSha: SHA,
      start: 4,
      end: 6,
      lineCount: 30,
      code: "line 4\nline 5\nline 6",
      more: 0,
    });
    expect(github.getContents).toHaveBeenCalledWith("a", "b", SHA, "src/x.ts");
    expect(res.headers.get("Cache-Control")).toBe("public, max-age=3600");
  });

  test("without a range, the file's first lines", async () => {
    const res = await get({ path: "src/x.ts", sha: SHA });
    expect(await res.json()).toMatchObject({ start: 1, end: 30, more: 0 });
  });

  test("a pasted link's branch is resolved to its head, and cached briefly", async () => {
    const HEAD = "b".repeat(40);
    github.resolveCommit.mockResolvedValue(HEAD);
    const res = await get({ path: "src/x.ts", ref: "main", start: "2", end: "3" });
    expect(await res.json()).toMatchObject({ commitSha: HEAD, start: 2, end: 3, code: "line 2\nline 3" });
    expect(github.resolveCommit).toHaveBeenCalledWith("a", "b", "main");
    expect(github.getContents).toHaveBeenCalledWith("a", "b", HEAD, "src/x.ts");
    expect(res.headers.get("Cache-Control")).toBe("public, max-age=60");
    // An empty ref is the default branch.
    await get({ path: "src/x.ts", ref: "" });
    expect(github.resolveCommit).toHaveBeenLastCalledWith("a", "b", "main");
  });

  test("only a full commit SHA or a ref, a safe path and a whole range; refused before calling GitHub", async () => {
    for (const q of <Record<string, string>[]>[
      { path: "src/x.ts" },
      { path: "src/x.ts", sha: SHA, ref: "main" },
      { path: "src/x.ts", ref: "x".repeat(251) },
      { path: "src/x.ts", sha: "main" },
      { path: "src/x.ts", sha: SHA.slice(0, 7) },
      { path: "../x", sha: SHA },
      { path: "", sha: SHA },
      { path: "x.ts", sha: SHA, start: "4" },
      { path: "x.ts", sha: SHA, start: "9", end: "3" },
      { path: "x.ts", sha: SHA, start: "0", end: "3" },
      { path: "x.ts", sha: SHA, start: "a", end: "3" },
    ]) {
      expect((await get(q)).status, JSON.stringify(q)).toBe(400);
    }
    expect((await get({ path: "x.ts", sha: SHA }, "bad owner")).status).toBe(400);
    expect(github.getRepo).not.toHaveBeenCalled();
  });

  test("a private or missing repository is not found, and its file is never read", async () => {
    github.getRepo.mockRejectedValue(new github.GitHubError("Repository not found.", 404, "not_found"));
    expect((await get({ path: "x.ts", sha: SHA, start: "1", end: "2" })).status).toBe(404);
    expect(github.getContents).not.toHaveBeenCalled();
  });

  test("lines past the end, folders, binary and too-large files are refused", async () => {
    expect((await get({ path: "x.ts", sha: SHA, start: "40", end: "44" })).status).toBe(404);
    github.getContents.mockResolvedValue({ kind: "dir", entries: [] });
    expect((await get({ path: "src", sha: SHA })).status).toBe(400);
    github.getContents.mockResolvedValue({ kind: "file", file: { path: "a.png", text: null, reason: "binary" } });
    expect((await get({ path: "a.png", sha: SHA })).status).toBe(422);
    github.getContents.mockResolvedValue({ kind: "file", file: { path: "a.c", text: null, reason: "too_large" } });
    expect((await get({ path: "a.c", sha: SHA })).status).toBe(422);
  });

  test("GitHub's rate limit is passed on", async () => {
    github.getContents.mockRejectedValue(new github.GitHubError("Slow down.", 403, "rate_limited"));
    expect((await get({ path: "x.ts", sha: SHA })).status).toBe(429);
  });
});
