import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { isoWeek, previousWeek, weekLabel, weekRange } from "@/lib/digest";
import { repoKey } from "@/lib/source";
import { asUser, drain, makePost, makeUser, setup, type T } from "./helpers";

const DAY = 24 * 60 * 60 * 1000;
const KEY = repoKey("acme", "lib");

describe("digest weeks", () => {
  it("names ISO weeks in UTC and finds their range", () => {
    expect(isoWeek(Date.parse("2026-12-14T12:00:00Z"))).toBe("2026-W51");
    expect(isoWeek(Date.parse("2026-12-13T23:59:00Z"))).toBe("2026-W50");
    expect(isoWeek(Date.parse("2021-01-01T00:00:00Z"))).toBe("2020-W53");
    expect(isoWeek(Date.parse("2024-12-30T00:00:00Z"))).toBe("2025-W01");
    expect(weekRange("2026-W51")).toEqual({
      start: Date.parse("2026-12-14T00:00:00Z"),
      end: Date.parse("2026-12-21T00:00:00Z"),
    });
    expect(weekRange("2025-W53")).toBeNull();
    expect(weekRange("2026-W5")).toBeNull();
    expect(previousWeek(Date.parse("2026-12-14T10:19:00Z"))).toBe("2026-W50");
    expect(weekLabel(weekRange("2026-W50")!)).toBe("Dec 7 – 13");
    expect(weekLabel(weekRange("2026-W49")!)).toBe("Nov 30 – Dec 6");
  });
});

const notes = (t: T, userId: Id<"users">) =>
  t.run((ctx) =>
    ctx.db
      .query("notifications")
      .withIndex("by_user_latest", (q) => q.eq("userId", userId))
      .collect(),
  );

describe("watch alerts", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.parse("2026-12-09T09:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  async function post(t: T, authorId: Id<"users">) {
    const postId = await makePost(t, authorId, { repoKey: KEY });
    await t.mutation(internal.fanout.fanOutPost, { postId });
    await drain(t);
    return postId;
  }

  it("sends one alert a day per repository, counting its posts", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const ben = await makeUser(t);
    const cy = await makeUser(t);
    const dee = await makeUser(t);
    await t.run(async (ctx) => {
      for (const userId of [ben, cy, dee]) await ctx.db.insert("repoFollows", { userId, repoKey: KEY });
      await ctx.db.insert("repoStats", { repoKey: KEY, owner: "Acme", repo: "Lib", followerCount: 3 });
      await ctx.db.insert("mutes", { userId: cy, kind: "repo", value: KEY });
    });
    await asUser(t, dee).mutation(api.users.setAlert, { kind: "watch", on: false });

    await post(t, ana);
    vi.advanceTimersByTime(3 * 60 * 60 * 1000);
    await post(t, ana);
    // Your own post about it doesn't alert you.
    await post(t, ben);
    const [first] = await notes(t, ben);
    expect([await notes(t, ben)].map((n) => n.length)).toEqual([1]);
    expect(first).toMatchObject({ kind: "watch", count: 2, repoKey: KEY, actorIds: [] });
    // Muted the repository, or turned watch alerts off: nothing.
    expect(await notes(t, cy)).toEqual([]);
    expect(await notes(t, dee)).toEqual([]);

    const list = await asUser(t, ben).query(api.notifications.list, {
      mentions: false,
      paginationOpts: { numItems: 10, cursor: null },
    });
    expect(list.page[0]).toMatchObject({ kind: "watch", count: 2, repo: { owner: "Acme", repo: "Lib" } });

    // The next day is a new alert.
    vi.advanceTimersByTime(DAY);
    await post(t, ana);
    expect((await notes(t, ben)).map((n) => n.count).sort()).toEqual([1, 2]);
  });
});

describe("the weekly digest", () => {
  afterEach(() => vi.useRealTimers());

  const WEEK = "2026-W50";

  /** A post about acme/lib (and tagged `t:rust`) made during that week, with some engagement. */
  async function weekPost(t: T, authorId: Id<"users">, at: string, reactions: number, tags: string[] = []) {
    vi.setSystemTime(Date.parse(at));
    const postId = await makePost(t, authorId, { repoKey: KEY, reactionTotal: reactions, body: `post ${reactions}` });
    await t.run(async (ctx) => {
      for (const tag of tags) await ctx.db.insert("postTags", { tag, postId, at: Date.now() });
    });
    return postId;
  }

  it("goes to people whose follows had news, once a week, and reads with their rules", async () => {
    vi.useFakeTimers();
    // Creation times only move forward, so the clock starts before anything is made.
    vi.setSystemTime(Date.parse("2026-12-06T08:00:00Z"));
    const t = setup();
    const ana = await makeUser(t);
    const ben = await makeUser(t);
    const quiet = await makeUser(t);
    const off = await makeUser(t);
    const muted = await makeUser(t);
    await t.run(async (ctx) => {
      for (const userId of [ben, off]) await ctx.db.insert("repoFollows", { userId, repoKey: KEY });
      await ctx.db.insert("repoFollows", { userId: ana, repoKey: KEY });
      await ctx.db.insert("tagFollows", { userId: ben, tag: "t:rust" });
      await ctx.db.insert("tagFollows", { userId: quiet, tag: "t:zig" });
      await ctx.db.insert("mutes", { userId: ben, kind: "user", value: muted });
    });
    await asUser(t, off).mutation(api.users.setAlert, { kind: "digest", on: false });

    const ids = [
      await weekPost(t, ana, "2026-12-07T09:00:00Z", 1, ["t:rust"]),
      await weekPost(t, ana, "2026-12-08T09:00:00Z", 9, ["t:rust"]),
      await weekPost(t, ana, "2026-12-09T09:00:00Z", 5),
      await weekPost(t, ana, "2026-12-10T09:00:00Z", 7),
      await weekPost(t, muted, "2026-12-11T09:00:00Z", 50),
    ];
    // Outside the week.
    await weekPost(t, ana, "2026-12-14T09:00:00Z", 99);
    const tagOnly = await makePost(t, ana, { body: "rust only", reactionTotal: 3 });
    await t.run((ctx) =>
      ctx.db.insert("postTags", { tag: "t:rust", postId: tagOnly, at: Date.parse("2026-12-12T09:00:00Z") }),
    );

    vi.setSystemTime(Date.parse("2026-12-14T10:19:00Z"));
    await t.mutation(internal.digest.start, {});
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    const digests = await t.run((ctx) => ctx.db.query("notifications").collect());
    // Ana hears of the other author's post; quiet's topic had nothing; off turned it off.
    expect(digests.map((n) => [n.userId, n.kind, n.week])).toEqual([
      [ana, "digest", WEEK],
      [ben, "digest", WEEK],
    ]);
    // Sending the same week again doesn't add a second one.
    await t.mutation(internal.digest.sendBatch, { week: WEEK, cursor: null });
    expect(await notes(t, ben)).toHaveLength(1);

    const digest = await asUser(t, ben).query(api.digest.get, { week: WEEK });
    expect(digest?.repos.map((s) => [s.repo, s.count, s.posts.map((p) => p.body)])).toEqual([
      [{ owner: "acme", repo: "lib" }, 5, ["post 9", "post 7", "post 5"]],
    ]);
    // A post already shown under the repository isn't repeated under the topic.
    expect(digest?.tags.map((s) => [s.key, s.posts.map((p) => p.body)])).toEqual([["t:rust", ["rust only", "post 1"]]]);
    expect(ids).toHaveLength(5);

    expect(await asUser(t, ben).query(api.digest.get, { week: "2026-W99" })).toBeNull();
    await expect(asUser(t, ben).query(api.digest.get, { week: "2027-W10" })).rejects.toThrow(/hasn't happened/);
  });
});
