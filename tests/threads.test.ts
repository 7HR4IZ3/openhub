import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { asUser, drain, getPost, lines, makeUser, page, ref, setup, stubGitHub, type T } from "./helpers";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const text = (body: string) => ({ body, sources: [] });

async function publish(t: T, userId: Id<"users">, bodies: string[]) {
  return await asUser(t, userId).action(api.posts.publishThread, { parts: bodies.map(text), quoteOfId: null });
}

async function parts(t: T, viewerId: Id<"users"> | null, rootId: Id<"posts">) {
  const as = viewerId ? asUser(t, viewerId) : t;
  return await as.query(api.posts.thread, { postId: rootId });
}

describe("threads", () => {
  it("publishes a chain numbered 1, 2, 3 after the top-level post", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const rootId = await publish(t, ana, ["One", "Two", "Three", "Four"]);
    await drain(t);
    const chain = await parts(t, null, rootId);
    expect(chain.map((p) => [p.body, p.threadIndex])).toEqual([
      ["Two", 1],
      ["Three", 2],
      ["Four", 3],
    ]);
    const root = await getPost(t, rootId);
    expect(root?.threadCount).toBe(3);
    // Each part replies to the one before.
    expect(chain[1]?.replyToId).toBe(chain[0]?._id);
    // The first continuation isn't listed again among the replies.
    const replies = await t.query(api.posts.replies, { postId: rootId, paginationOpts: page });
    expect(replies.page).toHaveLength(0);
  });

  it("continues only from the last part, and only by the author", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const ben = await makeUser(t);
    const rootId = await publish(t, ana, ["One", "Two"]);
    const [two] = await parts(t, null, rootId);

    const three = await asUser(t, ana).mutation(api.posts.reply, { postId: two!._id, body: "Three" });
    expect((await getPost(t, three))?.threadIndex).toBe(2);
    // Answering yourself higher up is an ordinary reply.
    const aside = await asUser(t, ana).mutation(api.posts.reply, { postId: rootId, body: "Aside" });
    expect((await getPost(t, aside))?.threadIndex).toBeUndefined();
    // So is someone else's reply to the last part.
    const other = await asUser(t, ben).mutation(api.posts.reply, { postId: three, body: "Nice" });
    expect((await getPost(t, other))?.threadIndex).toBeUndefined();
    expect((await getPost(t, rootId))?.threadCount).toBe(2);
    // A plain post answered by its author starts a thread.
    const solo = await asUser(t, ana).mutation(api.posts.createText, { body: "Solo" });
    const next = await asUser(t, ana).mutation(api.posts.reply, { postId: solo, body: "More" });
    expect((await getPost(t, next))?.threadIndex).toBe(1);
  });

  it("keeps the count right when parts are deleted", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const rootId = await publish(t, ana, ["One", "Two", "Three"]);
    const [two, three] = await parts(t, null, rootId);
    // A middle part has a reply (the next part), so it becomes a tombstone.
    await asUser(t, ana).mutation(api.posts.remove, { postId: two!._id });
    expect((await getPost(t, rootId))?.threadCount).toBe(2);
    // Deleting the last part also clears the tombstone above it.
    await asUser(t, ana).mutation(api.posts.remove, { postId: three!._id });
    await drain(t);
    expect((await getPost(t, rootId))?.threadCount).toBe(0);
    expect(await getPost(t, two!._id)).toBeNull();
    // Numbering starts again from 1.
    const again = await asUser(t, ana).mutation(api.posts.reply, { postId: rootId, body: "Again" });
    expect((await getPost(t, again))?.threadIndex).toBe(1);
  });

  it("publishes nothing when one part's code fails", async () => {
    const t = setup();
    const ana = await makeUser(t);
    stubGitHub({ "acme/lib/a.ts": lines(10) });
    await expect(
      asUser(t, ana).action(api.posts.publishThread, {
        quoteOfId: null,
        parts: [
          { body: "One", sources: [ref("a.ts", 1, 2)] },
          { body: "Two", sources: [ref("missing.ts", 1, 2)] },
        ],
      }),
    ).rejects.toThrow("isn't available");
    expect(await t.run((ctx) => ctx.db.query("posts").collect())).toHaveLength(0);
  });

  it("publishes code in any part", async () => {
    const t = setup();
    const ana = await makeUser(t);
    stubGitHub({ "acme/lib/a.ts": lines(10) });
    const rootId = await asUser(t, ana).action(api.posts.publishThread, {
      quoteOfId: null,
      parts: [
        { body: "One", sources: [] },
        { body: "Two", sources: [ref("a.ts", 3, 4)] },
      ],
    });
    const [two] = await parts(t, null, rootId);
    expect(two?.sources[0]?.code).toBe("line 3\nline 4");
  });

  it("spends the post limit for each part", async () => {
    const t = setup();
    // New accounts may post 10 times an hour.
    const ana = await makeUser(t);
    await publish(t, ana, ["1", "2", "3", "4", "5", "6"]);
    await expect(publish(t, ana, ["7", "8", "9", "10", "11"])).rejects.toThrow("posting quickly");
    expect(await t.run((ctx) => ctx.db.query("posts").collect())).toHaveLength(6);
  });

  it("limits a thread's length", async () => {
    const t = setup();
    const ana = await makeUser(t);
    await expect(publish(t, ana, Array.from({ length: 11 }, (_, i) => `${i}`))).rejects.toThrow("at most 10");
    await expect(publish(t, ana, ["One", "  "])).rejects.toThrow("Part 2 can't be empty");
  });

  it("hides the thread from someone the author blocked", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const ben = await makeUser(t);
    const rootId = await publish(t, ana, ["One", "Two"]);
    await asUser(t, ana).mutation(api.privacy.block, { userId: ben });
    expect(await parts(t, ben, rootId)).toHaveLength(0);
    expect(await parts(t, null, rootId)).toHaveLength(1);
  });
});
