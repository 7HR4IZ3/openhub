import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { extractHashtags, postTagsFrom, readerUrlForGitHub, swapTarget } from "@/lib/source";
import { asUser, lines, makeUser, page, ref, setup, stubGitHub, type T } from "./helpers";

describe("extractHashtags", () => {
  it("finds topics in prose only", () => {
    expect(extractHashtags("Reading #Rust and #async-io today. #rust again")).toEqual(["rust", "async-io"]);
    expect(extractHashtags("`#notag` and\n```\n#include <stdio.h>\n```\n#c-lang")).toEqual(["c-lang"]);
  });

  it("skips numbers, anchors, entities and C#", () => {
    expect(extractHashtags("Issue #123 and #42")).toEqual([]);
    expect(extractHashtags("see example.com/#intro, a&#35;b, C# and F#")).toEqual([]);
    expect(extractHashtags("#v2 #2fa")).toEqual(["v2", "2fa"]);
  });

  it("puts repository tags first and caps the total", () => {
    const repo = ["l:rust", "t:a", "t:b", "t:c", "t:d", "t:e", "t:f", "t:g"];
    expect(postTagsFrom(repo, "#a #x #y #z")).toEqual([...repo, "t:x", "t:y"]);
  });
});

describe("readerUrlForGitHub", () => {
  it("maps repositories, folders and files to the reader", () => {
    expect(readerUrlForGitHub("https://github.com/tokio-rs/tokio")).toBe("/repos/tokio-rs/tokio");
    expect(readerUrlForGitHub("https://github.com/tokio-rs/tokio.git")).toBe("/repos/tokio-rs/tokio");
    expect(readerUrlForGitHub("https://github.com/tokio-rs/tokio/tree/master/tokio/src")).toBe(
      "/repos/tokio-rs/tokio/tree/master/tokio/src",
    );
    expect(readerUrlForGitHub("https://www.github.com/a/b/blob/main/src/x.rs#L3-L9")).toBe(
      "/repos/a/b/blob/main/src/x.rs#L3-L9",
    );
  });

  it("leaves other links alone", () => {
    for (const href of [
      "https://github.com/tokio-rs",
      "https://github.com/tokio-rs/tokio/issues/1",
      "https://github.com/settings/profile",
      "https://github.com/a/b/blob/main/../../etc",
      "http://github.com/a/b",
      "https://gitlab.com/a/b",
      "/u/ada",
    ]) {
      expect(readerUrlForGitHub(href), href).toBeNull();
    }
  });
});

describe("hashtag tags", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    stubGitHub({ "acme/lib/src/a.ts": lines(40) }, [], {
      "acme/lib": { topics: ["parsing", "cli"], language: "TypeScript" },
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  async function tagged(t: T, tag: string) {
    return (await t.query(api.tags.posts, { tag, paginationOpts: page })).page.map((p) => p._id);
  }

  async function publish(t: T, userId: Id<"users">, body: string) {
    const id = await asUser(t, userId).action(api.posts.publish, {
      body,
      sources: [ref("src/a.ts", 1, 3)],
      replyToId: null,
      quoteOfId: null,
    });
    // Tags are written with the post; draining would run the clock past the edit window.
    return id;
  }

  it("tags text posts and posts with code, but not replies", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const text = await asUser(t, ana).mutation(api.posts.createText, { body: "Learning #Zig" });
    expect(await t.query(api.tags.forPost, { postId: text })).toEqual(["t:zig"]);
    expect(await tagged(t, "t:zig")).toEqual([text]);

    const code = await publish(t, ana, "A tidy #parser, see `#cli`");
    expect(await t.query(api.tags.forPost, { postId: code })).toEqual([
      "l:typescript",
      "t:parsing",
      "t:cli",
      "t:parser",
    ]);

    const reply = await asUser(t, ana).mutation(api.posts.reply, { postId: text, body: "#zig" });
    expect(await t.query(api.tags.forPost, { postId: reply })).toEqual([]);
  });

  it("re-tags an edited post and keeps its repository's tags", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const id = await publish(t, ana, "About #lexers");
    await asUser(t, ana).mutation(api.posts.edit, { postId: id, body: "About #tokenizers" });
    expect(await t.query(api.tags.forPost, { postId: id })).toEqual([
      "l:typescript",
      "t:parsing",
      "t:cli",
      "t:tokenizers",
    ]);
    expect(await tagged(t, "t:lexers")).toEqual([]);
    expect(await tagged(t, "t:tokenizers")).toEqual([id]);
  });
});

describe("swapTarget (GitHub URL swap)", () => {
  it("opens repositories, folders and files in the reader", () => {
    expect(swapTarget("/tokio-rs/tokio")).toBe("/repos/tokio-rs/tokio");
    expect(swapTarget("/tokio-rs")).toBe("/repos/tokio-rs");
    expect(swapTarget("/tokio-rs/tokio.git")).toBe("/repos/tokio-rs/tokio");
    expect(swapTarget("/tokio-rs/tokio/tree/master")).toBe("/repos/tokio-rs/tokio/tree/master");
    expect(swapTarget("/tokio-rs/tokio/tree/master/tokio/src")).toBe("/repos/tokio-rs/tokio/tree/master/tokio/src");
    expect(swapTarget("/tokio-rs/tokio/blob/master/tokio/src/lib.rs")).toBe(
      "/repos/tokio-rs/tokio/blob/master/tokio/src/lib.rs",
    );
    expect(swapTarget("/a/b/blame/main/src/x.rs")).toBe("/repos/a/b/blob/main/src/x.rs");
    expect(swapTarget("/a/b/raw/main/src/x.rs")).toBe("/repos/a/b/blob/main/src/x.rs");
    expect(swapTarget("/a/b/blob/main/My%20File.md")).toBe("/repos/a/b/blob/main/My%20File.md");
  });

  it("opens commits and comparisons in Write", () => {
    const sha = "a".repeat(40);
    expect(swapTarget(`/a/b/commit/${sha}`)).toBe(
      `/compose?link=${encodeURIComponent(`https://github.com/a/b/commit/${sha}`)}`,
    );
    expect(swapTarget("/a/b/compare/main...feat/x")).toBe(
      `/compose?link=${encodeURIComponent("https://github.com/a/b/compare/main...feat/x")}`,
    );
    expect(swapTarget("/a/b/compare/main...fork:dev")).toBe(
      `/compose?link=${encodeURIComponent("https://github.com/a/b/compare/main...fork%3Adev")}`,
    );
  });

  it("opens the repository for its other pages", () => {
    expect(swapTarget("/a/b/issues/1")).toBe("/repos/a/b");
    expect(swapTarget("/a/b/pull/12/files")).toBe("/repos/a/b");
    expect(swapTarget("/a/b/commit/not-a-sha")).toBe("/repos/a/b");
    expect(swapTarget("/a/b/tree")).toBe("/repos/a/b");
  });

  it("refuses GitHub's and OpenHub's own pages and unsafe paths", () => {
    for (const path of [
      "/",
      "/robots.txt",
      "/-dash",
      "/settings",
      "/settings/profile",
      "/orgs/rust-lang/repositories",
      "/u/ada/replies",
      "/explore/x",
      "/a/b/blob/main/../../etc",
      "/a/b%2Fc",
      "/a/%E0%A4%A",
    ]) {
      expect(swapTarget(path), path).toBeNull();
    }
  });
});
