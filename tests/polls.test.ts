import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { composeSearch, optionParam, parseSourceParam, POLL_DURATIONS } from "@/lib/source";
import { asUser, drain, getPost, lines, makeUser, ref, setup, stubGitHub, type T } from "./helpers";

const HOUR = POLL_DURATIONS[0].ms;

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

async function makePoll(t: T, author: Id<"users">, options = ["Tabs", "Spaces"]) {
  return await asUser(t, author).mutation(api.posts.createText, {
    body: "Which?",
    poll: { options, duration: HOUR },
  });
}

async function pollAs(t: T, postId: Id<"posts">, viewer: Id<"users"> | null) {
  const as = viewer ? asUser(t, viewer) : t;
  return (await as.query(api.posts.get, { postId }))!.poll!;
}

describe("polls", () => {
  it("counts one vote each and hides counts until you vote", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const ben = await makeUser(t);
    const cy = await makeUser(t);
    const postId = await makePoll(t, ana);

    await asUser(t, ben).mutation(api.polls.vote, { postId, option: 1 });
    await expect(asUser(t, ben).mutation(api.polls.vote, { postId, option: 0 })).rejects.toThrow(/already voted/);
    await expect(asUser(t, ana).mutation(api.polls.vote, { postId, option: 0 })).rejects.toThrow(/your own poll/);
    await expect(asUser(t, cy).mutation(api.polls.vote, { postId, option: 2 })).rejects.toThrow(/one of the options/);

    expect(await pollAs(t, postId, cy)).toMatchObject({
      options: [
        { text: "Tabs", votes: null },
        { text: "Spaces", votes: null },
      ],
      total: 1,
      closed: false,
      viewerVote: null,
    });
    expect((await pollAs(t, postId, ben)).options.map((o) => o.votes)).toEqual([0, 1]);
    expect((await pollAs(t, postId, ben)).viewerVote).toBe(1);
    expect((await pollAs(t, postId, ana)).options.map((o) => o.votes)).toEqual([0, 1]);
  });

  it("closes on time and then shows everyone the results", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const ben = await makeUser(t);
    const postId = await makePoll(t, ana);
    vi.advanceTimersByTime(HOUR + 1);
    await drain(t);
    await expect(asUser(t, ben).mutation(api.polls.vote, { postId, option: 0 })).rejects.toThrow(/closed/);
    const poll = await pollAs(t, postId, null);
    expect(poll.closed).toBe(true);
    expect(poll.options.map((o) => o.votes)).toEqual([0, 0]);
    expect(await t.run(async (ctx) => (await ctx.db.get(postId))!.poll!.closed)).toBe(true);
  });

  it("refuses blocked voters and held posts", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const ben = await makeUser(t);
    const cy = await makeUser(t);
    const postId = await makePoll(t, ana);
    await asUser(t, ana).mutation(api.privacy.block, { userId: ben });
    await expect(asUser(t, ben).mutation(api.polls.vote, { postId, option: 0 })).rejects.toThrow(/isn't available/);

    await t.run((ctx) => ctx.db.patch(postId, { heldAt: Date.now() }));
    await expect(asUser(t, cy).mutation(api.polls.vote, { postId, option: 0 })).rejects.toThrow(/isn't available/);
  });

  it("validates options and where a poll can go", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const bad = async (poll: { options: string[]; duration: number }, extra = {}) =>
      await asUser(t, ana).mutation(api.posts.createText, { body: "?", poll, ...extra });
    await expect(bad({ options: ["Only"], duration: HOUR })).rejects.toThrow(/2 to 4 options/);
    await expect(bad({ options: ["a", "b", "c", "d", "e"], duration: HOUR })).rejects.toThrow(/2 to 4 options/);
    await expect(bad({ options: ["a", " "], duration: HOUR })).rejects.toThrow(/can't be empty/);
    await expect(bad({ options: ["a", "x".repeat(51)], duration: HOUR })).rejects.toThrow(/at most 50/);
    await expect(bad({ options: ["Yes", "yes"], duration: HOUR })).rejects.toThrow(/different/);
    await expect(bad({ options: ["a", "b"], duration: 5 })).rejects.toThrow(/how long/);
    await expect(bad({ options: ["a", "b"], duration: HOUR }, { question: true })).rejects.toThrow(/Only a post/);
  });

  it("removes votes with the post", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const ben = await makeUser(t);
    const postId = await makePoll(t, ana);
    await asUser(t, ben).mutation(api.polls.vote, { postId, option: 0 });
    await asUser(t, ana).mutation(api.posts.remove, { postId });
    await drain(t);
    expect(await t.run((ctx) => ctx.db.query("pollVotes").collect())).toEqual([]);
  });
});

describe("code in poll options", () => {
  type Ref = ReturnType<typeof ref> & { proposed?: string };
  const publishPoll = (t: T, as: Id<"users">, sources: Ref[], optionRefs: (Ref | null)[]) =>
    asUser(t, as).action(api.posts.publish, {
      body: "Which is clearer?",
      sources,
      replyToId: null,
      quoteOfId: null,
      poll: { options: ["This one", "That one"], duration: HOUR, sources: optionRefs },
    });

  it("fetches each option's lines with the post and shows them under the option", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const ben = await makeUser(t);
    const calls = stubGitHub({ "acme/lib/a.ts": lines(10), "acme/lib/b.ts": lines(10, "other") });
    const postId = await publishPoll(t, ana, [], [ref("a.ts", 2, 3), ref("b.ts", 5, 5)]);
    // One fetch per file, and the repository's metadata once.
    expect(calls.filter((c) => c.includes("raw.githubusercontent.com"))).toHaveLength(2);

    const stored = await getPost(t, postId);
    expect(stored?.sources).toEqual([]);
    expect(stored?.repoKey).toBe("github:acme/lib");
    expect(stored?.poll?.options.map((o) => o.source?.code)).toEqual(["line 2\nline 3", "other 5"]);

    // The view carries each option's code, and voting keeps it.
    await asUser(t, ben).mutation(api.polls.vote, { postId, option: 0 });
    const poll = await pollAs(t, postId, ben);
    expect(poll.options.map((o) => [o.votes, o.source?.path ?? null])).toEqual([
      [1, "a.ts"],
      [0, "b.ts"],
    ]);
    // The reader lists the post on the quoted files.
    const refs = await t.run((ctx) => ctx.db.query("codeRefs").collect());
    expect(refs.map((r) => r.path).sort()).toEqual(["a.ts", "b.ts"]);
  });

  it("leaves options without code alone", async () => {
    const t = setup();
    const ana = await makeUser(t);
    stubGitHub({ "acme/lib/a.ts": lines(10) });
    const postId = await publishPoll(t, ana, [ref("a.ts", 1, 1)], [null, ref("a.ts", 4, 4)]);
    await drain(t);
    const poll = await pollAs(t, postId, null);
    expect(poll.options.map((o) => o.source?.code ?? null)).toEqual([null, "line 4"]);
    expect((await getPost(t, postId))?.sources?.[0]?.code).toBe("line 1");
  });

  it("shares the post's limits on pieces and lines", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const calls = stubGitHub({ "acme/lib/a.ts": lines(300) });
    const four = [1, 2, 3, 4].map((n) => ref("a.ts", n, n));
    await expect(publishPoll(t, ana, four, [ref("a.ts", 9, 9), null])).rejects.toThrow(/at most 4 pieces/);
    await expect(publishPoll(t, ana, [ref("a.ts", 1, 120)], [ref("a.ts", 1, 81), null])).rejects.toThrow(
      /at most 200 lines/,
    );
    await expect(publishPoll(t, ana, [], [ref("a.ts", 1, 1), ref("a.ts", 2, 2), ref("a.ts", 3, 3)])).rejects.toThrow(
      /belongs to an option/,
    );
    await expect(publishPoll(t, ana, [], [{ ...ref("a.ts", 1, 1), proposed: "x" }, null])).rejects.toThrow(
      /can't be a suggestion/,
    );
    expect(calls).toHaveLength(0);
  });

  it("refuses a private repository, publishing nothing", async () => {
    const t = setup();
    const ana = await makeUser(t);
    stubGitHub({ "acme/lib/a.ts": lines(5), "acme/secret/s.ts": lines(5) }, ["acme/secret"]);
    await expect(publishPoll(t, ana, [ref("a.ts", 1, 1)], [ref("s.ts", 1, 2, "acme", "secret"), null])).rejects.toThrow(
      "Only public repositories can be quoted.",
    );
    expect(await t.run((ctx) => ctx.db.query("posts").collect())).toEqual([]);
  });

  it("never takes option code through a path that doesn't fetch it", async () => {
    const t = setup();
    const ana = await makeUser(t);
    await expect(
      asUser(t, ana).mutation(api.posts.createText, {
        body: "Which?",
        poll: { options: ["A", "B"], duration: HOUR, sources: [ref("a.ts", 1, 1), null] },
      }),
    ).rejects.toThrow(/published with its code/);
  });

  it("schedules a poll with code and fetches it when it runs", async () => {
    const t = setup();
    const ana = await makeUser(t);
    stubGitHub({ "acme/lib/a.ts": lines(10) });
    const schedule = (optionRefs: (ReturnType<typeof ref> | null)[], sources: ReturnType<typeof ref>[] = []) =>
      asUser(t, ana).mutation(api.scheduledPosts.create, {
        parts: [{ body: "Later", sources }],
        quoteOfId: null,
        question: false,
        poll: { options: ["A", "B"], duration: HOUR, sources: optionRefs },
        runAt: Date.now() + 2 * HOUR,
      });
    await expect(
      schedule(
        [ref("a.ts", 1, 1), null],
        [1, 2, 3, 4].map((n) => ref("a.ts", n, n)),
      ),
    ).rejects.toThrow(/at most 4 pieces/);
    await expect(schedule([{ ...ref("a.ts", 1, 1), commitSha: "abc" }, null])).rejects.toThrow(/full commit SHA/);
    await schedule([null, ref("a.ts", 3, 4)]);
    vi.advanceTimersByTime(2 * HOUR + 1000);
    await drain(t);
    const [post] = await t.run((ctx) => ctx.db.query("posts").collect());
    expect(post?.poll?.options.map((o) => o.source?.code ?? null)).toEqual([null, "line 3\nline 4"]);
  });
});

describe("Write's address for poll options' code", () => {
  it("keeps each option's code under its own parameter", () => {
    const a = { owner: "acme", repo: "lib", sha: "a".repeat(40), ref: "main", path: "src/a.ts", start: 2, end: 3 };
    const search = new URLSearchParams(
      composeSearch({ parts: [[a], []], options: [[null, { ...a, start: 9, end: 9 }], [a]] }),
    );
    expect(search.getAll("s")).toHaveLength(1);
    expect(search.has(optionParam(0))).toBe(false);
    expect(parseSourceParam(search.get(optionParam(1))!)).toMatchObject({ path: "src/a.ts", start: 9, end: 9 });
    // A later part's options have their own names.
    expect(optionParam(0, 1)).toBe("p1o0");
    expect(parseSourceParam(search.get("p1o0")!)).toMatchObject({ start: 2, end: 3 });
  });
});
