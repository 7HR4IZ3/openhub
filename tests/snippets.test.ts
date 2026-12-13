import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { asUser, drain, lines, makeUser, page, ref, setup, stubGitHub, type T } from "./helpers";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

async function library(t: T, userId: Id<"users">, repoKey: string | null = null) {
  return (await asUser(t, userId).query(api.snippets.list, { repoKey, paginationOpts: page })).page;
}

async function codePost(t: T, userId: Id<"users">, path = "src/a.ts") {
  const postId = await asUser(t, userId).action(api.posts.publish, {
    body: "Look",
    sources: [ref(path, 2, 3), ref(path, 5, 6)],
    replyToId: null,
    quoteOfId: null,
  });
  await drain(t);
  return postId;
}

describe("snippets", () => {
  it("saves lines fetched by the server, once", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const calls = stubGitHub({ "acme/lib/src/a.ts": lines(20) });
    const as = asUser(t, ana);
    const id = await as.action(api.snippets.save, { ref: ref("src/a.ts", 2, 4) });
    const fetched = calls.length;
    expect(await as.action(api.snippets.save, { ref: { ...ref("src/a.ts", 2, 4), commitSha: "A".repeat(40) } })).toBe(
      id,
    );
    expect(calls.length).toBe(fetched);
    const [s] = await library(t, ana);
    expect(s?.source.code).toBe("line 2\nline 3\nline 4");
    expect(s?.credit).toBeNull();
  });

  it("refuses private repositories", async () => {
    const t = setup();
    const ana = await makeUser(t);
    stubGitHub({ "acme/secret/a.ts": lines(5) }, ["acme/secret"]);
    await expect(
      asUser(t, ana).action(api.snippets.save, { ref: ref("a.ts", 1, 2, "acme", "secret") }),
    ).rejects.toThrow("Only public repositories");
    expect(await library(t, ana)).toEqual([]);
  });

  it("filters by repository and lists the library's repositories", async () => {
    const t = setup();
    const ana = await makeUser(t);
    stubGitHub({ "acme/lib/a.ts": lines(5), "acme/app/b.ts": lines(5), "zed/tool/c.ts": lines(5) });
    const as = asUser(t, ana);
    await as.action(api.snippets.save, { ref: ref("a.ts", 1, 2) });
    await as.action(api.snippets.save, { ref: ref("a.ts", 3, 4) });
    await as.action(api.snippets.save, { ref: ref("b.ts", 1, 2, "acme", "app") });
    await as.action(api.snippets.save, { ref: ref("c.ts", 1, 2, "zed", "tool") });
    expect((await as.query(api.snippets.repos, {})).map((r) => r.repoKey)).toEqual([
      "github:acme/app",
      "github:acme/lib",
      "github:zed/tool",
    ]);
    expect(await library(t, ana, "github:acme/lib")).toHaveLength(2);
    expect(await library(t, ana)).toHaveLength(4);
  });

  it("edits the note and the lines, within limits", async () => {
    const t = setup();
    const ana = await makeUser(t);
    stubGitHub({ "acme/lib/a.ts": lines(10) });
    const as = asUser(t, ana);
    const id = await as.action(api.snippets.save, { ref: ref("a.ts", 2, 3) });
    const other = await as.action(api.snippets.save, { ref: ref("a.ts", 5, 6) });
    await as.mutation(api.snippets.setNote, { snippetId: id, note: "  **why** this  " });
    await expect(as.mutation(api.snippets.setNote, { snippetId: id, note: "x".repeat(2001) })).rejects.toThrow(
      "at most 2,000",
    );
    await as.action(api.snippets.reslice, { snippetId: id, startLine: 1, endLine: 4 });
    const s = (await library(t, ana)).find((x) => x._id === id);
    expect(s?.note).toBe("**why** this");
    expect(s?.source.code).toBe(lines(4));
    await expect(as.action(api.snippets.reslice, { snippetId: id, startLine: 9, endLine: 12 })).rejects.toThrow(
      "don't exist",
    );
    await expect(as.action(api.snippets.reslice, { snippetId: id, startLine: 5, endLine: 6 })).rejects.toThrow(
      "already saved",
    );
    await as.mutation(api.snippets.remove, { snippetId: other });
    expect(await library(t, ana)).toHaveLength(1);
  });

  it("lets only the owner read or change a snippet", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const ben = await makeUser(t);
    stubGitHub({ "acme/lib/a.ts": lines(10) });
    const id = await asUser(t, ana).action(api.snippets.save, { ref: ref("a.ts", 2, 3) });
    const bens = asUser(t, ben);
    expect(await library(t, ben)).toEqual([]);
    await expect(bens.mutation(api.snippets.setNote, { snippetId: id, note: "mine" })).rejects.toThrow("doesn't exist");
    await expect(bens.action(api.snippets.reslice, { snippetId: id, startLine: 1, endLine: 2 })).rejects.toThrow(
      "doesn't exist",
    );
    await expect(bens.mutation(api.snippets.remove, { snippetId: id })).rejects.toThrow("doesn't exist");
    await expect(t.query(api.snippets.list, { repoKey: null, paginationOpts: page })).rejects.toThrow();
  });
});

describe("forks", () => {
  it("copies a post's code with credit, which outlives the post", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const ben = await makeUser(t);
    stubGitHub({ "acme/lib/src/a.ts": lines(10) });
    const postId = await codePost(t, ana);
    const calls = stubGitHub({ "acme/lib/src/a.ts": lines(10) });
    const id = await asUser(t, ben).mutation(api.snippets.fork, { postId, sourceIndex: 1 });
    expect(calls).toEqual([]);
    expect(await asUser(t, ben).mutation(api.snippets.fork, { postId, sourceIndex: 1 })).toBe(id);
    let [s] = await library(t, ben);
    expect(s?.source.code).toBe("line 5\nline 6");
    expect(s?.credit).toMatchObject({ kind: "post", postId });
    await asUser(t, ana).mutation(api.posts.remove, { postId });
    await drain(t);
    [s] = await library(t, ben);
    expect(s?.source.code).toBe("line 5\nline 6");
    expect(s?.credit).toEqual({ kind: "gone", from: "post" });
    // Saving from your own post carries no credit.
    const own = await codePost(t, ana, "src/a.ts");
    await asUser(t, ana).mutation(api.snippets.fork, { postId: own, sourceIndex: 0 });
    expect((await library(t, ana))[0]?.credit).toBeNull();
  });

  it("refuses a post the viewer can't see", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const ben = await makeUser(t);
    stubGitHub({ "acme/lib/src/a.ts": lines(10) });
    const postId = await codePost(t, ana);
    await asUser(t, ana).mutation(api.privacy.block, { userId: ben });
    await expect(asUser(t, ben).mutation(api.snippets.fork, { postId, sourceIndex: 0 })).rejects.toThrow(
      "isn't available",
    );
    await expect(asUser(t, ana).mutation(api.snippets.fork, { postId, sourceIndex: 7 })).rejects.toThrow("no code");
  });
});
