import { describe, expect, it } from "vitest";
import {
  hasDotSegment,
  safeNextPath,
  formatSourceParam,
  parseSourceParam,
  parentDirs,
  parseReaderPath,
  parseOrigins,
  isSafeRepoPath,
  languageFromPath,
  matchesMutedWord,
  normalizeMuteWord,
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

describe("safeNextPath", () => {
  it("keeps paths on this site", () => {
    expect(safeNextPath("/compose?link=x")).toBe("/compose?link=x");
    expect(safeNextPath("/u/ana#top")).toBe("/u/ana#top");
  });
  it("refuses anything a browser could read as another site", () => {
    for (const bad of [
      null,
      "",
      "https://evil.example",
      "//evil.example",
      "/\\evil.example",
      "/\t/evil.example",
      "/\n/evil.example",
      "evil.example",
      "javascript:alert(1)",
    ]) {
      expect(safeNextPath(bad)).toBe("/");
    }
  });
});

describe("hasDotSegment", () => {
  it("lets ordinary GitHub API paths through", () => {
    for (const ok of [
      "https://api.github.com/repos/ana/tempo",
      "https://api.github.com/repos/ana/tempo/contents/.github/workflows",
      "https://api.github.com/repos/ana/tempo/compare/v1.0...v1.1",
      "https://api.github.com/repos/ana/tempo.js/commits/main",
      "https://api.github.com/search/repositories?q=../x",
      "/repos/ana/tempo/contents/a.../b",
    ]) {
      expect(hasDotSegment(ok)).toBe(false);
    }
  });
  it("refuses paths the URL parser would resolve elsewhere", () => {
    for (const bad of [
      "https://api.github.com/repos/ana/tempo/compare/../../../user...x",
      "https://api.github.com/repos/../user",
      "https://api.github.com/repos/ana/%2e%2e/x",
      "https://api.github.com/repos/ana/tempo/%2E",
      "https://api.github.com/repos/ana/tempo/..",
      "https://api.github.com/repos/ana\\..\\user",
      "/repos/ana/./tempo",
    ]) {
      expect(hasDotSegment(bad)).toBe(true);
    }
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
    expect(parseGitHubBlobUrl("https://github.com/tokio-rs/mini-redis/blob/master/src/db.rs#L120-L140")).toEqual({
      owner: "tokio-rs",
      repo: "mini-redis",
      ref: "master",
      path: "src/db.rs",
      range: { start: 120, end: 140 },
    });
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

describe("parseOrigins", () => {
  it("reduces entries to origins and tolerates common mistakes", () => {
    expect(parseOrigins("https://openhub-mocha.vercel.app/")).toEqual(["https://openhub-mocha.vercel.app"]);
    expect(parseOrigins(" openhub-mocha.vercel.app , http://localhost:3000/path ")).toEqual([
      "https://openhub-mocha.vercel.app",
      "http://localhost:3000",
    ]);
    expect(parseOrigins('"https://a.example"')).toEqual(["https://a.example"]);
  });
  it("drops invalid and non-web entries", () => {
    expect(parseOrigins("javascript:alert(1), ftp://x.example, ,")).toEqual([]);
  });
});

describe("parseReaderPath", () => {
  it("parses root, tree and blob paths", () => {
    expect(parseReaderPath("/repos/tokio-rs/mini-redis")).toEqual({
      owner: "tokio-rs",
      repo: "mini-redis",
      mode: "root",
      ref: null,
      path: "",
    });
    expect(parseReaderPath("/repos/o/r/tree/main/src")).toMatchObject({ mode: "tree", ref: "main", path: "src" });
    expect(parseReaderPath("/repos/o/r/blob/feature%2Fx/src/a%20b.ts")).toMatchObject({
      mode: "blob",
      ref: "feature/x",
      path: "src/a b.ts",
    });
  });
  it("rejects other and unsafe paths", () => {
    expect(parseReaderPath("/explore")).toBeNull();
    expect(parseReaderPath("/repos/o/r/blob/main")).toBeNull();
    expect(parseReaderPath("/repos/o/r/tree/main/../x")).toBeNull();
    expect(parseReaderPath("/repos/o/r/raw/main/a")).toBeNull();
  });
});

describe("parentDirs", () => {
  it("lists every folder above a path", () => {
    expect(parentDirs("")).toEqual([""]);
    expect(parentDirs("a")).toEqual([""]);
    expect(parentDirs("a/b/c.ts")).toEqual(["", "a", "a/b"]);
  });
});

describe("muted words", () => {
  it("normalises what is stored", () => {
    expect(normalizeMuteWord("  Borrow   Checker ")).toBe("borrow checker");
    expect(normalizeMuteWord("   ")).toBeNull();
    expect(normalizeMuteWord("x".repeat(61))).toBeNull();
  });

  it("matches whole words and phrases, ignoring case", () => {
    expect(matchesMutedWord("I love Rust!", ["rust"])).toBe(true);
    expect(matchesMutedWord("a trusty tool", ["rust"])).toBe(false);
    expect(matchesMutedWord("rusty", ["rust"])).toBe(false);
    expect(matchesMutedWord("the Borrow\nchecker", ["borrow checker"])).toBe(true);
    expect(matchesMutedWord("Go is fun", ["go"])).toBe(true);
    expect(matchesMutedWord("good", ["go"])).toBe(false);
    expect(matchesMutedWord("c++ again", ["c++"])).toBe(true);
    expect(matchesMutedWord("über alles", ["über"])).toBe(true);
    expect(matchesMutedWord("anything", [])).toBe(false);
  });
});

describe("source params", () => {
  const sha = "b".repeat(40);
  it("round-trips coordinates", () => {
    const p = { owner: "acme", repo: "lib", sha, ref: "main", path: "src/a b.ts", start: 3, end: 9 };
    expect(parseSourceParam(formatSourceParam(p))).toEqual(p);
  });
  it("keeps an unknown sha or ref empty", () => {
    const p = { owner: "acme", repo: "lib", sha: null, ref: null, path: "a.ts", start: 1, end: 1 };
    expect(parseSourceParam(formatSourceParam(p))).toEqual(p);
  });
  it("rejects bad parts", () => {
    expect(parseSourceParam("acme|lib||main|../x|1|2")).toBeNull();
    expect(parseSourceParam("acme|lib|abc|main|a.ts|1|2")).toBeNull();
    expect(parseSourceParam("acme|lib||main|a.ts|5|2")).toBeNull();
    expect(parseSourceParam("acme|lib||main|a.ts|1|500")).toBeNull();
    expect(parseSourceParam("acme|lib|a.ts")).toBeNull();
  });
});

describe("formatDuration", () => {
  it("writes minutes and seconds", async () => {
    const { formatDuration } = await import("@/lib/source");
    expect(formatDuration(0)).toBe("0:00");
    expect(formatDuration(41_600)).toBe("0:42");
    expect(formatDuration(60_000)).toBe("1:00");
  });
});
