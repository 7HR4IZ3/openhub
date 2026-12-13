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
    await expect(
      publish(
        t,
        ana,
        Array.from({ length: 11 }, (_, i) => `${i}`),
      ),
    ).rejects.toThrow("at most 10");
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

describe("threads with attachments in every part", () => {
  const B = "b".repeat(40);
  const PATCH = "@@ -1 +1 @@\n-old\n+new";
  const HOUR = 60 * 60 * 1000;

  async function upload(t: T, userId: Id<"users">) {
    const storageId = await t.run((ctx) => ctx.storage.store(new Blob([new Uint8Array(16)], { type: "image/png" })));
    await asUser(t, userId).mutation(api.media.register, { storageId });
    return storageId;
  }

  it("publishes each part like a post of its own: code, a change, a poll with code, images", async () => {
    const t = setup();
    const ana = await makeUser(t);
    stubGitHub(
      { "acme/lib/a.ts": lines(10) },
      [],
      {},
      {
        [`acme/lib/${B}`]: [{ filename: "src/a.ts", additions: 1, deletions: 1, patch: PATCH }],
      },
    );
    const image = await upload(t, ana);
    const rootId = await asUser(t, ana).action(api.posts.publishThread, {
      quoteOfId: null,
      parts: [
        { body: "Code", sources: [ref("a.ts", 1, 2)] },
        {
          body: "A change",
          sources: [],
          diff: { owner: "acme", repo: "lib", baseSha: null, headSha: B, path: "src/a.ts" },
        },
        {
          body: "Which?",
          sources: [],
          poll: { options: ["This", "That"], duration: HOUR, sources: [ref("a.ts", 4, 4), null] },
        },
        { body: "A picture", sources: [], images: [{ storageId: image }] },
      ],
    });
    const chain = [await t.query(api.posts.get, { postId: rootId }), ...(await parts(t, null, rootId))];
    expect(chain.map((p) => p!.body)).toEqual(["Code", "A change", "Which?", "A picture"]);
    expect(chain[0]!.sources[0]!.code).toBe("line 1\nline 2");
    expect(chain[1]!.diff?.patch).toBe(PATCH);
    expect(chain[2]!.poll?.options.map((o) => o.source?.code ?? null)).toEqual(["line 4", null]);
    expect(chain[3]!.images).toHaveLength(1);

    // A later part's poll takes votes like any other.
    const ben = await makeUser(t);
    await asUser(t, ben).mutation(api.polls.vote, { postId: chain[2]!._id, option: 1 });
    expect((await t.query(api.posts.get, { postId: chain[2]!._id }))!.poll!.total).toBe(1);
  });

  it("checks each part's own limits and publishes nothing if one fails", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const calls = stubGitHub({ "acme/lib/a.ts": lines(10) });
    const image = await upload(t, ana);
    const thread = (second: Record<string, unknown>) =>
      asUser(t, ana).action(api.posts.publishThread, {
        quoteOfId: null,
        parts: [
          { body: "One", sources: [] },
          { body: "Two", sources: [], ...second },
        ],
      });
    await expect(
      thread({
        sources: [ref("a.ts", 1, 1)],
        diff: { owner: "acme", repo: "lib", baseSha: null, headSha: B, path: "src/a.ts" },
      }),
    ).rejects.toThrow(/Part 2 can have code or a change/);
    await expect(
      thread({ poll: { options: ["A", "B"], duration: HOUR }, images: [{ storageId: image }] }),
    ).rejects.toThrow(/Part 2 can have a poll or images/);
    await expect(
      thread({
        sources: [1, 2, 3].map((n) => ref("a.ts", n, n)),
        poll: { options: ["A", "B"], duration: HOUR, sources: [ref("a.ts", 9, 9), ref("a.ts", 8, 8)] },
      }),
    ).rejects.toThrow(/Part 2 can quote at most 4/);
    expect(calls).toHaveLength(0);
    // The same upload can't go in two parts.
    await expect(
      asUser(t, ana).action(api.posts.publishThread, {
        quoteOfId: null,
        parts: [
          { body: "One", sources: [], images: [{ storageId: image }] },
          { body: "Two", sources: [], images: [{ storageId: image }] },
        ],
      }),
    ).rejects.toThrow();
    expect(await t.run((ctx) => ctx.db.query("posts").collect())).toEqual([]);
  });

  it("still refuses a poll on someone else's post", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const ben = await makeUser(t);
    stubGitHub({ "acme/lib/a.ts": lines(10) });
    const postId = await asUser(t, ana).mutation(api.posts.createText, { body: "Hi" });
    await expect(
      asUser(t, ben).action(api.posts.publish, {
        body: "Vote",
        sources: [ref("a.ts", 1, 1)],
        replyToId: postId,
        quoteOfId: null,
        poll: { options: ["A", "B"], duration: HOUR },
      }),
    ).rejects.toThrow(/part of your own thread/);
  });

  it("schedules a thread whose parts carry a change and a poll", async () => {
    const t = setup();
    const ana = await makeUser(t);
    stubGitHub(
      { "acme/lib/a.ts": lines(10) },
      [],
      {},
      {
        [`acme/lib/${B}`]: [{ filename: "src/a.ts", additions: 1, deletions: 1, patch: PATCH }],
      },
    );
    await asUser(t, ana).mutation(api.scheduledPosts.create, {
      parts: [
        {
          body: "Later",
          sources: [],
          diff: { owner: "acme", repo: "lib", baseSha: null, headSha: B, path: "src/a.ts" },
        },
        {
          body: "Vote",
          sources: [],
          poll: { options: ["A", "B"], duration: HOUR, sources: [null, ref("a.ts", 2, 2)] },
        },
      ],
      quoteOfId: null,
      question: false,
      poll: null,
      runAt: Date.now() + 2 * HOUR,
    });
    await expect(
      asUser(t, ana).mutation(api.scheduledPosts.create, {
        parts: [
          {
            body: "Bad",
            sources: [],
            diff: { owner: "acme", repo: "lib", baseSha: null, headSha: "abc", path: "a.ts" },
          },
        ],
        quoteOfId: null,
        question: false,
        poll: null,
        runAt: Date.now() + 2 * HOUR,
      }),
    ).rejects.toThrow(/full commit SHAs/);
    vi.advanceTimersByTime(2 * HOUR + 1000);
    await t.finishInProgressScheduledFunctions();
    const posts = await t.run((ctx) => ctx.db.query("posts").collect());
    expect(posts.map((p) => [p.body, !!p.diff, p.poll?.options[1]?.source?.code ?? null])).toEqual([
      ["Later", true, null],
      ["Vote", false, "line 2"],
    ]);
  });
});
