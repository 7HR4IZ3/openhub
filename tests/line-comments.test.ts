import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { asUser, drain, getPost, makePost, makeUser, page, SHA, setup, type T } from "./helpers";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const code = ["a();", "b();", "c();", "d();", "e();"].join("\n");

/** A post quoting lines 10–14 of one file and 1–5 of another. */
async function codePost(t: T, authorId: Id<"users">) {
  const base = {
    kind: "lines" as const,
    provider: "github" as const,
    owner: "acme",
    repo: "lib",
    commitSha: SHA,
    ref: "main",
    language: "typescript",
    code,
    license: null,
  };
  return await makePost(t, authorId, {
    repoKey: "github:acme/lib",
    sources: [
      { ...base, path: "a.ts", startLine: 10, endLine: 14 },
      { ...base, path: "b.ts", startLine: 1, endLine: 5 },
    ],
  });
}

const at = (sourceIndex: number, startLine: number, endLine: number) => ({ sourceIndex, startLine, endLine });

describe("line comments", () => {
  it("stores the anchor, counts the range and shows the lines above the reply", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const ben = await makeUser(t);
    const postId = await codePost(t, ana);
    const as = asUser(t, ben);
    await as.mutation(api.posts.reply, { postId, body: "Why b?", anchor: at(0, 11, 12) });
    await as.mutation(api.posts.reply, { postId, body: "And here", anchor: at(0, 11, 12) });
    await as.mutation(api.posts.reply, { postId, body: "Other file", anchor: at(1, 5, 5) });
    await as.mutation(api.posts.reply, { postId, body: "Plain" });
    await drain(t);

    expect((await getPost(t, postId))?.anchorCounts).toEqual([
      { ...at(0, 11, 12), count: 2 },
      { ...at(1, 5, 5), count: 1 },
    ]);
    const there = await t.query(api.posts.repliesAt, { postId, anchor: at(0, 11, 12), paginationOpts: page });
    expect(there.page.map((p) => p.body)).toEqual(["Why b?", "And here"]);
    expect(there.page[0]?.anchorExcerpt).toEqual({ path: "a.ts", language: "typescript", startLine: 11, code: "b();\nc();" });
    const all = await t.query(api.posts.replies, { postId, paginationOpts: page });
    expect(all.page).toHaveLength(4);
  });

  it("refuses lines outside the post's code", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const postId = await codePost(t, ana);
    const as = asUser(t, ana);
    await expect(as.mutation(api.posts.reply, { postId, body: "x", anchor: at(2, 1, 1) })).rejects.toThrow(
      "isn't in the post",
    );
    await expect(as.mutation(api.posts.reply, { postId, body: "x", anchor: at(0, 9, 10) })).rejects.toThrow(
      "aren't in the post's code",
    );
    await expect(as.mutation(api.posts.reply, { postId, body: "x", anchor: at(0, 13, 12) })).rejects.toThrow(
      "Invalid line range",
    );
    const plain = await makePost(t, ana);
    await expect(as.mutation(api.posts.reply, { postId: plain, body: "x", anchor: at(0, 1, 1) })).rejects.toThrow(
      "isn't in the post",
    );
  });

  it("takes the count away when a comment is deleted", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const ben = await makeUser(t);
    const postId = await codePost(t, ana);
    const one = await asUser(t, ben).mutation(api.posts.reply, { postId, body: "1", anchor: at(0, 10, 10) });
    const two = await asUser(t, ben).mutation(api.posts.reply, { postId, body: "2", anchor: at(0, 10, 10) });
    await asUser(t, ben).mutation(api.posts.remove, { postId: one });
    expect((await getPost(t, postId))?.anchorCounts).toEqual([{ ...at(0, 10, 10), count: 1 }]);
    await asUser(t, ben).mutation(api.posts.remove, { postId: two });
    expect((await getPost(t, postId))?.anchorCounts).toEqual([]);
  });

  it("keeps counts for at most 50 ranges, and still saves the rest", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const long = Array.from({ length: 60 }, (_, i) => `l${i}`).join("\n");
    const postId = await makePost(t, ana, {
      sources: [
        {
          kind: "lines",
          provider: "github",
          owner: "acme",
          repo: "lib",
          commitSha: SHA,
          ref: null,
          path: "a.ts",
          startLine: 1,
          endLine: 60,
          language: "typescript",
          code: long,
          license: null,
        },
      ],
    });
    // Wait an hour every few replies: 51 at once would pass the hourly post limit.
    for (let n = 1; n <= 51; n++) {
      await asUser(t, ana).mutation(api.posts.reply, { postId, body: `${n}`, anchor: at(0, n, n) });
      if (n % 9 === 0) await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
    }
    const post = await getPost(t, postId);
    expect(post?.anchorCounts).toHaveLength(50);
    const last = await t.query(api.posts.repliesAt, { postId, anchor: at(0, 51, 51), paginationOpts: page });
    expect(last.page.map((p) => p.body)).toEqual(["51"]);
  });

  it("hides comments by someone the viewer blocked", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const ben = await makeUser(t);
    const cy = await makeUser(t);
    const postId = await codePost(t, ana);
    await asUser(t, ben).mutation(api.posts.reply, { postId, body: "Hi", anchor: at(0, 10, 10) });
    await asUser(t, cy).mutation(api.privacy.block, { userId: ben });
    const seen = await asUser(t, cy).query(api.posts.repliesAt, { postId, anchor: at(0, 10, 10), paginationOpts: page });
    expect(seen.page).toHaveLength(0);
  });
});
