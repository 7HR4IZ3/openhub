import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { MAX_DRAFTS, MAX_SCHEDULED, MIN_SCHEDULE_MS } from "@/lib/source";
import { asUser, drain, lines, makeUser, page, ref, setup, stubGitHub, type T } from "./helpers";

beforeEach(() => {
  vi.useFakeTimers();
  stubGitHub({ "acme/lib/src/a.ts": lines(40) });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const HOUR = 60 * 60 * 1000;

async function postsBy(t: T, authorId: Id<"users">) {
  return (await t.query(api.posts.byAuthor, { authorId, paginationOpts: page })).page;
}

describe("drafts", () => {
  it("saves, updates and keeps the newest 20", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const ben = await makeUser(t);
    const save = (draftId: Id<"drafts"> | null, body: string, as = ana) =>
      asUser(t, as).mutation(api.drafts.save, { draftId, bodies: [body], search: "", context: ":" });

    const first = await save(null, "one");
    expect(await save(first, "one, longer")).toBe(first);
    await expect(save(first, "mine now", ben)).rejects.toThrow(/isn't yours/);

    for (let i = 0; i < MAX_DRAFTS; i++) {
      vi.advanceTimersByTime(1000);
      await save(null, `draft ${i}`);
    }
    const drafts = await asUser(t, ana).query(api.drafts.list, {});
    expect(drafts).toHaveLength(MAX_DRAFTS);
    expect(drafts[0]!.bodies).toEqual([`draft ${MAX_DRAFTS - 1}`]);
    expect(drafts.some((d) => d._id === first)).toBe(false);
    expect(await asUser(t, ben).query(api.drafts.list, {})).toEqual([]);

    await asUser(t, ben).mutation(api.drafts.remove, { draftId: drafts[0]!._id });
    expect(await asUser(t, ana).query(api.drafts.list, {})).toHaveLength(MAX_DRAFTS);
    await asUser(t, ana).mutation(api.drafts.remove, { draftId: drafts[0]!._id });
    expect(await asUser(t, ana).query(api.drafts.list, {})).toHaveLength(MAX_DRAFTS - 1);
  });
});

describe("scheduled posts", () => {
  type Part = { body: string; sources: ReturnType<typeof ref>[] };
  const text = (body: string): Part => ({ body, sources: [] });

  async function schedule(t: T, as: Id<"users">, parts: Part[] = [text("Later")], runAt = Date.now() + HOUR) {
    return await asUser(t, as).mutation(api.scheduledPosts.create, {
      parts,
      quoteOfId: null,
      question: false,
      poll: null,
      runAt,
    });
  }

  it("publishes at the time, with its code", async () => {
    const t = setup();
    const ana = await makeUser(t, { login: "ana" });
    await schedule(t, ana, [{ body: "Look at this", sources: [ref("src/a.ts", 1, 3)] }]);
    await schedule(t, ana, [text("A thread"), text("of two")], Date.now() + 2 * HOUR);
    expect(await postsBy(t, ana)).toEqual([]);
    expect(await asUser(t, ana).query(api.scheduledPosts.list, {})).toHaveLength(2);

    vi.advanceTimersByTime(HOUR + 1000);
    await t.finishInProgressScheduledFunctions();
    const posts = await postsBy(t, ana);
    expect(posts.map((p) => p.body)).toEqual(["Look at this"]);
    expect(posts[0]!.sources[0]!.code).toContain("line 1");
    expect(await asUser(t, ana).query(api.scheduledPosts.list, {})).toHaveLength(1);

    await drain(t);
    expect((await postsBy(t, ana)).map((p) => p.body)).toEqual(["A thread", "Look at this"]);
    expect(await asUser(t, ana).query(api.scheduledPosts.list, {})).toEqual([]);
  });

  it("checks the time and the cap, and can be cancelled", async () => {
    const t = setup();
    const ana = await makeUser(t, { login: "ana" });
    await expect(schedule(t, ana, [text("soon")], Date.now() + MIN_SCHEDULE_MS / 5)).rejects.toThrow(/5 minutes/);
    await expect(schedule(t, ana, [text("late")], Date.now() + 40 * 24 * HOUR)).rejects.toThrow(/30 days/);
    await expect(schedule(t, ana, [text(" ")])).rejects.toThrow(/empty/);

    const ids = [];
    for (let i = 0; i < MAX_SCHEDULED; i++) ids.push(await schedule(t, ana, [text(`post ${i}`)]));
    await expect(schedule(t, ana)).rejects.toThrow(/up to 10/);

    for (const id of ids) await asUser(t, ana).mutation(api.scheduledPosts.cancel, { scheduledId: id });
    await drain(t);
    expect(await postsBy(t, ana)).toEqual([]);
    expect(await asUser(t, ana).query(api.scheduledPosts.list, {})).toEqual([]);
  });

  it("records a failure instead of losing it", async () => {
    const t = setup();
    const ana = await makeUser(t, { login: "ana" });
    await schedule(t, ana, [{ body: "Gone by then", sources: [ref("src/missing.ts", 1, 3)] }]);
    const suspended = await schedule(t, ana, [text("After suspension")], Date.now() + 2 * HOUR);
    await t.run((ctx) => ctx.db.patch(ana, { suspendedAt: Date.now() }));
    await drain(t);
    const rows = await asUser(t, ana).query(api.scheduledPosts.list, {});
    expect(rows.map((r) => r.status)).toEqual(["failed", "failed"]);
    expect(rows[0]!.error).toBeTruthy();
    expect(rows.find((r) => r._id === suspended)!.error).toMatch(/suspended/);
    expect(await postsBy(t, ana)).toEqual([]);
  });
});
