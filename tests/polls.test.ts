import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { POLL_DURATIONS } from "@/lib/source";
import { asUser, drain, makeUser, setup, type T } from "./helpers";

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
