import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { asUser, drain, lines, makePost, makeUser, ref, setup, SHA, stubGitHub, type T } from "./helpers";

beforeEach(() => {
  vi.useFakeTimers();
  stubGitHub({ "acme/lib/src/a.ts": lines(40), "acme/lib/src/b.ts": lines(10) });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const OTHER = "b".repeat(40);

async function publish(t: T, userId: Id<"users">, sources: ReturnType<typeof ref>[], body = "Look") {
  const id = await asUser(t, userId).action(api.posts.publish, { body, sources, replyToId: null, quoteOfId: null });
  await drain(t);
  return id;
}

async function forFile(t: T, viewer: Id<"users"> | null, path = "src/a.ts", sha = SHA) {
  const as = viewer ? asUser(t, viewer) : t;
  return await as.query(api.codeRefs.forFile, { owner: "Acme", repo: "lib", path, sha });
}

describe("discussion markers", () => {
  it("marks ranges at this commit and lists the rest", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const ben = await makeUser(t);
    const one = await publish(t, ana, [ref("src/a.ts", 3, 5), ref("src/b.ts", 1, 2)]);
    const two = await publish(t, ben, [ref("src/a.ts", 3, 5)]);
    const old = await publish(t, ben, [{ ...ref("src/a.ts", 10, 12), commitSha: OTHER }]);

    const res = await forFile(t, null);
    expect(res.marks).toEqual([{ startLine: 3, endLine: 5, postIds: expect.arrayContaining([one, two]) }]);
    expect(res.posts.map((p) => [p.post._id, p.atCommit])).toEqual([
      [old, false],
      [two, true],
      [one, true],
    ]);
    expect(res.posts[0]!.ranges).toEqual([{ startLine: 10, endLine: 12 }]);
    expect((await forFile(t, null, "src/b.ts")).marks).toHaveLength(1);
    expect((await forFile(t, null, "src/c.ts")).posts).toEqual([]);
  });

  it("counts only posts the viewer can see, and forgets deleted posts", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const ben = await makeUser(t);
    const gone = await publish(t, ana, [ref("src/a.ts", 1, 1)]);
    const blocked = await publish(t, ben, [ref("src/a.ts", 2, 2)]);
    const held = await publish(
      t,
      ben,
      [ref("src/a.ts", 4, 4)],
      "x https://a.dev https://b.dev https://c.dev https://d.dev",
    );
    await asUser(t, ana).mutation(api.privacy.block, { userId: ben });
    await asUser(t, ana).mutation(api.posts.remove, { postId: gone });
    await drain(t);

    expect((await forFile(t, ana)).posts).toEqual([]);
    const anon = await forFile(t, null);
    expect(anon.posts.map((p) => p.post._id)).toEqual([blocked]);
    expect(anon.marks.flatMap((m) => m.postIds)).toEqual([blocked]);
    expect((await forFile(t, ben)).posts.map((p) => p.post._id)).toEqual([held, blocked]);
    const left = await t.run((ctx) => ctx.db.query("codeRefs").collect());
    expect(left.some((r) => r.postId === gone)).toBe(false);
  });

  it("backfills posts written before markers", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const id = await makePost(t, ana, {
      sources: [
        {
          kind: "lines",
          provider: "github",
          language: "typescript",
          code: "x",
          license: null,
          ...ref("src/a.ts", 7, 8),
        },
      ],
    });
    expect((await forFile(t, null)).posts).toEqual([]);
    await t.mutation(internal.migrations.run, { fn: "migrations:codeRefsBackfill" });
    await drain(t);
    await t.mutation(internal.migrations.run, { fn: "migrations:codeRefsBackfill" });
    await drain(t);
    expect((await forFile(t, null)).marks).toEqual([{ startLine: 7, endLine: 8, postIds: [id] }]);
  });
});
