import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { repoKey, repoTagsFrom, tagHref } from "@/lib/source";
import { asUser, drain, lines, makePost, makeUser, page, ref, setup, stubGitHub, type T } from "./helpers";

beforeEach(() => {
  vi.useFakeTimers();
  stubGitHub({ "acme/lib/src/a.ts": lines(40), "other/tool/main.go": lines(10) }, [], {
    "acme/lib": { topics: ["parsing", "cli"], language: "TypeScript" },
    "other/tool": { topics: [], language: "Go" },
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function publish(t: T, userId: Id<"users">, sources = [ref("src/a.ts", 1, 3)], extra = {}) {
  const id = await asUser(t, userId).action(api.posts.publish, {
    body: "Look",
    sources,
    replyToId: null,
    quoteOfId: null,
    ...extra,
  });
  await drain(t);
  return id;
}

async function tagged(t: T, tag: string, viewer: Id<"users"> | null = null) {
  const as = viewer ? asUser(t, viewer) : t;
  return (await as.query(api.tags.posts, { tag, paginationOpts: page })).page.map((p) => p._id);
}

describe("topic and language tags", () => {
  it("tags a post with its first repository's language and topics", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const id = await publish(t, ana, [ref("src/a.ts", 1, 3), ref("main.go", 1, 2, "other", "tool")]);
    expect(await t.query(api.tags.forPost, { postId: id })).toEqual(["l:typescript", "t:parsing", "t:cli"]);
    expect(await tagged(t, "t:cli")).toEqual([id]);
    expect(await tagged(t, "l:go")).toEqual([]);
    expect(await t.query(api.tags.summary, { tag: "l:typescript" })).toEqual({ recent: 1, capped: false });

    // Replies aren't tagged, even with code.
    const reply = await publish(t, ana, [ref("src/a.ts", 4, 5)], { replyToId: id });
    expect(await t.query(api.tags.forPost, { postId: reply })).toEqual([]);
    expect(await tagged(t, "t:cli")).toEqual([id]);
  });

  it("removes a deleted post's tags", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const id = await publish(t, ana);
    await asUser(t, ana).mutation(api.posts.remove, { postId: id });
    await drain(t);
    expect(await tagged(t, "t:parsing")).toEqual([]);
    const rows = await t.run((ctx) => ctx.db.query("postTags").collect());
    expect(rows).toEqual([]);
  });

  it("follows the visibility rules", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const ben = await makeUser(t);
    const viewer = await makeUser(t);
    const fromAna = await publish(t, ana);
    const fromBen = await publish(t, ben);
    await asUser(t, viewer).mutation(api.privacy.block, { userId: ben });
    expect(await tagged(t, "t:cli", viewer)).toEqual([fromAna]);
    expect(await tagged(t, "t:cli")).toEqual([fromBen, fromAna]);
    expect(await asUser(t, viewer).query(api.tags.forPost, { postId: fromBen })).toEqual([]);

    await t.run((ctx) => ctx.db.patch(fromAna, { heldAt: Date.now() }));
    expect(await tagged(t, "t:cli")).toEqual([fromBen]);
    expect(await tagged(t, "t:cli", ana)).toEqual([fromBen, fromAna]);
  });

  it("backfills older posts once per repository", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const source = {
      kind: "lines" as const,
      provider: "github" as const,
      language: "typescript",
      code: "x",
      license: null,
      ...ref("src/a.ts", 1, 1),
    };
    const one = await makePost(t, ana, { repoKey: repoKey("acme", "lib"), sources: [source] });
    const two = await makePost(t, ana, { repoKey: repoKey("acme", "lib"), sources: [source] });
    await makePost(t, ana, { body: "no code" });
    expect(await tagged(t, "t:parsing")).toEqual([]);

    const calls = stubGitHub({}, [], { "acme/lib": { topics: ["parsing"], language: "Rust" } });
    expect(await t.action(internal.tags.backfill, {})).toEqual({ repos: 1 });
    expect(calls.filter((c) => c.includes("api.github.com"))).toHaveLength(1);
    await t.action(internal.tags.backfill, {});
    expect(await tagged(t, "t:parsing")).toEqual([two, one]);
    expect(await tagged(t, "l:rust")).toEqual([two, one]);
    const rows = await t.run((ctx) => ctx.db.query("postTags").collect());
    expect(rows).toHaveLength(4);
  });

  it("keeps tags well formed", () => {
    const topics = Array.from({ length: 12 }, (_, i) => `topic-${i}`);
    const tags = repoTagsFrom(["Bad Topic", "cli", "cli", ...topics], "C++");
    expect(tags[0]).toBe("l:c++");
    expect(tags[1]).toBe("t:cli");
    expect(tags).toHaveLength(10);
    expect(tagHref("l:c++")).toBe("/lang/c%2B%2B");
    expect(tagHref("t:cli")).toBe("/t/cli");
    expect(tagHref("x:nope")).toBe("/explore");
  });
});
