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
  return { getRepo: vi.fn(), resolveCommit: vi.fn(), getContents: vi.fn(), GitHubError };
});

// The route's GitHub calls, without the session and token plumbing behind them.
vi.mock("@/lib/github", () => github);

import { GET } from "@/app/api/repos/[owner]/[name]/file/route";
import { formatCodeInput, formatSourceParam, parseCodeInput, parseSourceParam, sourceParamFrom } from "@/lib/source";

const SHA = "a".repeat(40);

describe("parseCodeInput", () => {
  test("reads a repository, a ref, a path and lines from one field", () => {
    expect(parseCodeInput("vercel/next.js")).toEqual({
      owner: "vercel",
      repo: "next.js",
      ref: null,
      path: null,
      lines: [],
    });
    expect(parseCodeInput("vercel/next.js/packages/next/src/server/base-server.ts:10-24")).toEqual({
      owner: "vercel",
      repo: "next.js",
      ref: null,
      path: "packages/next/src/server/base-server.ts",
      lines: [{ start: 10, end: 24 }],
    });
    expect(parseCodeInput("a/b@canary/src/x.ts#L5-L9")).toMatchObject({
      ref: "canary",
      path: "src/x.ts",
      lines: [{ start: 5, end: 9 }],
    });
    expect(parseCodeInput("a/b/src/x.ts:7")).toMatchObject({ lines: [{ start: 7, end: 7 }] });
    expect(parseCodeInput("a/b/src/x.ts:24-10")).toMatchObject({ lines: [{ start: 10, end: 24 }] });
    expect(parseCodeInput("a/b/")).toMatchObject({ path: "" });
  });

  test("reads GitHub links", () => {
    expect(parseCodeInput(`https://github.com/a/b/blob/${SHA}/src/x.ts#L3-L4`)).toEqual({
      owner: "a",
      repo: "b",
      ref: SHA,
      path: "src/x.ts",
      lines: [{ start: 3, end: 4 }],
    });
    expect(parseCodeInput("https://github.com/a/b")).toMatchObject({ owner: "a", repo: "b", path: null });
  });

  test("rejects what isn't a repository", () => {
    expect(parseCodeInput("")).toBeNull();
    expect(parseCodeInput("just words")).toBeNull();
    expect(parseCodeInput("a")).toBeNull();
    expect(parseCodeInput("https://example.com/a/b")).toBeNull();
    expect(parseCodeInput("a/b/x.ts:0")).toMatchObject({ lines: [] });
  });

  test("reads several ranges, in order and merged", () => {
    expect(parseCodeInput("a/b/src/x.ts:15-19,4-7")).toMatchObject({
      lines: [
        { start: 4, end: 7 },
        { start: 15, end: 19 },
      ],
    });
    expect(parseCodeInput("a/b/src/x.ts:4-7,8-9")).toMatchObject({ lines: [{ start: 4, end: 9 }] });
    expect(parseCodeInput(`https://github.com/a/b/blob/${SHA}/x.ts#L1-L2,L9`)).toMatchObject({
      lines: [
        { start: 1, end: 2 },
        { start: 9, end: 9 },
      ],
    });
  });

  test("formats back to the same text", () => {
    for (const text of [
      "a/b",
      "a/b/",
      "a/b@dev/src/x.ts",
      "a/b/src/x.ts:7",
      "a/b/src/x.ts:10-24",
      "a/b/src/x.ts:4-7,15-19",
    ]) {
      expect(formatCodeInput(parseCodeInput(text)!)).toBe(text);
    }
  });
});

function get(path: string, ref = "", owner = "a", name = "b") {
  const q = new URLSearchParams({ path, ...(ref ? { ref } : {}) });
  return GET(new Request(`http://localhost/api/repos/${owner}/${name}/file?${q}`), {
    params: Promise.resolve({ owner, name }),
  });
}

describe("GET /api/repos/[owner]/[name]/file", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    github.getRepo.mockResolvedValue({ owner: "a", name: "b", defaultBranch: "main", license: "MIT" });
    github.resolveCommit.mockResolvedValue(SHA);
  });

  test("returns a public file's text at a commit", async () => {
    github.getContents.mockResolvedValue({ kind: "file", file: { path: "src/x.ts", text: "one\r\ntwo\n" } });
    const res = await get("src/x.ts");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      owner: "a",
      repo: "b",
      commitSha: SHA,
      ref: "main",
      path: "src/x.ts",
      language: "typescript",
      license: "MIT",
      lineCount: 2,
      text: "one\ntwo",
    });
    expect(github.resolveCommit).toHaveBeenCalledWith("a", "b", "main");
  });

  test("a commit link is immutable and has no ref", async () => {
    github.getContents.mockResolvedValue({ kind: "file", file: { path: "x.ts", text: "x" } });
    const res = await get("x.ts", SHA);
    expect((await res.json()).ref).toBeNull();
    expect(res.headers.get("Cache-Control")).toContain("immutable");
  });

  test("refuses bad input before calling GitHub", async () => {
    expect((await get("../etc/passwd")).status).toBe(400);
    expect((await get("x.ts", "", "bad owner")).status).toBe(400);
    expect(github.getRepo).not.toHaveBeenCalled();
  });

  test("private or missing repositories are not found", async () => {
    github.getRepo.mockRejectedValue(new github.GitHubError("Repository not found.", 404, "not_found"));
    const res = await get("x.ts");
    expect(res.status).toBe(404);
    expect(github.getContents).not.toHaveBeenCalled();
  });

  test("folders and binary files are refused", async () => {
    github.getContents.mockResolvedValue({ kind: "dir", entries: [] });
    expect((await get("src")).status).toBe(400);
    github.getContents.mockResolvedValue({ kind: "file", file: { path: "a.png", text: null, reason: "binary" } });
    expect((await get("a.png")).status).toBe(422);
  });
});

describe("sourceParamFrom", () => {
  test("pins code chosen in the field to the commit it was read at", () => {
    const param = sourceParamFrom({
      owner: "vercel",
      repo: "ms",
      commitSha: SHA,
      ref: "main",
      path: "src/index.ts",
      startLine: 3,
      endLine: 7,
    });
    expect(param).toEqual({
      owner: "vercel",
      repo: "ms",
      sha: SHA,
      ref: "main",
      path: "src/index.ts",
      start: 3,
      end: 7,
    });
    // It survives Write's address unchanged, so the server fetches the same lines again.
    expect(parseSourceParam(formatSourceParam(param))).toEqual(param);
  });
});
