import { describe, expect, it } from "vitest";
import {
  isSafeRepoPath,
  languageFromPath,
  parseGitHubBlobUrl,
  parseLineHash,
  readerBlobUrl,
  repoKey,
  sliceLines,
  splitLines,
} from "@/lib/source";

describe("parseLineHash", () => {
  it("reads single lines and ranges", () => {
    expect(parseLineHash("#L5")).toEqual({ start: 5, end: 5 });
    expect(parseLineHash("L10-L20")).toEqual({ start: 10, end: 20 });
    expect(parseLineHash("#L10-20")).toEqual({ start: 10, end: 20 });
  });
  it("normalizes reversed ranges", () => {
    expect(parseLineHash("#L20-L10")).toEqual({ start: 10, end: 20 });
  });
  it("rejects junk and zero", () => {
    expect(parseLineHash("#L0")).toBeNull();
    expect(parseLineHash("#readme")).toBeNull();
    expect(parseLineHash("")).toBeNull();
  });
});

describe("splitLines / sliceLines", () => {
  it("does not count a trailing newline as a line", () => {
    expect(splitLines("a\nb\n")).toEqual(["a", "b"]);
    expect(splitLines("a\r\nb")).toEqual(["a", "b"]);
  });
  it("slices inclusive 1-based ranges", () => {
    expect(sliceLines("one\ntwo\nthree\n", { start: 2, end: 3 })).toBe("two\nthree");
  });
  it("refuses out-of-range selections", () => {
    expect(sliceLines("one\ntwo", { start: 2, end: 3 })).toBeNull();
    expect(sliceLines("one", { start: 0, end: 1 })).toBeNull();
  });
});

describe("isSafeRepoPath", () => {
  it("accepts normal paths", () => {
    expect(isSafeRepoPath("src/lib/db.rs")).toBe(true);
    expect(isSafeRepoPath(".github/workflows/ci.yml")).toBe(true);
  });
  it("rejects traversal and absolute paths", () => {
    for (const p of ["../etc/passwd", "src/../../x", "/abs", "a//b", "a\\b", "", "./a"]) {
      expect(isSafeRepoPath(p), p).toBe(false);
    }
  });
});

describe("parseGitHubBlobUrl", () => {
  it("parses a file link with a range", () => {
    expect(
      parseGitHubBlobUrl("https://github.com/tokio-rs/mini-redis/blob/master/src/db.rs#L120-L140"),
    ).toEqual({ owner: "tokio-rs", repo: "mini-redis", ref: "master", path: "src/db.rs", range: { start: 120, end: 140 } });
  });
  it("rejects non-GitHub hosts, http, and tree links", () => {
    expect(parseGitHubBlobUrl("https://gitlab.com/a/b/blob/main/x.ts")).toBeNull();
    expect(parseGitHubBlobUrl("http://github.com/a/b/blob/main/x.ts")).toBeNull();
    expect(parseGitHubBlobUrl("https://github.com/a/b/tree/main/src")).toBeNull();
    expect(parseGitHubBlobUrl("not a url")).toBeNull();
  });
});

describe("helpers", () => {
  it("builds reader URLs with encoded segments", () => {
    expect(readerBlobUrl("o", "r", "main", "a b/c#d.ts", { start: 1, end: 2 })).toBe(
      "/repos/o/r/blob/main/a%20b/c%23d.ts#L1-L2",
    );
  });
  it("detects languages from paths", () => {
    expect(languageFromPath("src/db.rs")).toBe("rust");
    expect(languageFromPath("Dockerfile")).toBe("docker");
    expect(languageFromPath("app/page.tsx")).toBe("tsx");
    expect(languageFromPath("LICENSE")).toBe("text");
  });
  it("normalizes repo keys", () => {
    expect(repoKey("Tokio-RS", "Mini-Redis")).toBe("github:tokio-rs/mini-redis");
  });
});
