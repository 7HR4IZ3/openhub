import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { trendingPosts, trendingRepos } from "@/convex/ranking";
import { repoKey } from "@/lib/source";
import { asUser, makePost, makeUser, ref, setup, type T } from "./helpers";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const HOUR = 3_600_000;

function about(owner: string, repo: string) {
  return {
    repoKey: repoKey(owner, repo),
    sources: [
      {
        kind: "lines" as const,
        provider: "github" as const,
        language: "typescript",
        code: "x",
        license: null,
        ...ref("src/a.ts", 1, 1, owner, repo),
      },
    ],
  };
}

async function refresh(t: T) {
  await t.action(internal.trending.refresh, {});
}

async function trending(t: T, viewer: Id<"users"> | null = null) {
  return await (viewer ? asUser(t, viewer) : t).query(api.trending.get, {});
}

describe("trending", () => {
  it("ranks posts by engagement over age, and repositories by posts and replies", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const now = Date.now();
    const quiet = await makePost(t, ana, { body: "quiet" });
    const busy = await makePost(t, ana, { body: "busy", reactionTotal: 9, replyCount: 4 });
    const older = await makePost(t, ana, {
      body: "older",
      reactionTotal: 30,
      replyCount: 4,
      createdAt: now - 6 * HOUR,
    });
    // Two days old: too old for posts, still counts for its repository.
    await makePost(t, ana, { ...about("Acme", "Lib"), replyCount: 5, createdAt: now - 48 * HOUR });
    await makePost(t, ana, { ...about("acme", "lib") });
    await makePost(t, ana, { ...about("Other", "Tool"), replyCount: 1 });
    await makePost(t, ana, { ...about("Other", "Tool") });
    // Eight days old: out of every window.
    await makePost(t, ana, { ...about("Stale", "Repo"), replyCount: 50, createdAt: now - 8 * 24 * HOUR });

    await refresh(t);
    const res = await trending(t);
    expect(res.posts.slice(0, 2).map((p) => p._id)).toEqual([busy, older]);
    expect(res.posts.at(-1)?._id).toBe(quiet);
    expect(res.posts).toHaveLength(6);
    expect(res.repos).toEqual([
      { owner: "acme", repo: "lib", posts: 2, score: 7 },
      { owner: "Other", repo: "Tool", posts: 2, score: 3 },
    ]);
  });

  it("leaves out replies, removed and held posts, and suspended authors", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const sus = await makeUser(t, { suspendedAt: Date.now() });
    const kept = await makePost(t, ana);
    await makePost(t, ana, { isReply: true, replyToId: kept, rootId: kept });
    await makePost(t, ana, { removedAt: Date.now(), removedReason: "author" });
    await makePost(t, ana, { heldAt: Date.now() });
    await makePost(t, sus, { ...about("acme", "lib"), reactionTotal: 50 });

    await refresh(t);
    const res = await trending(t);
    expect(res.posts.map((p) => p._id)).toEqual([kept]);
    expect(res.repos).toEqual([]);
  });

  it("applies the viewer's blocks and mutes, and replaces the last run", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const ben = await makeUser(t);
    const cy = await makeUser(t);
    const viewer = await makeUser(t);
    const fromAna = await makePost(t, ana, { ...about("acme", "lib"), body: "about lib" });
    await makePost(t, ben, { body: "from ben" });
    await makePost(t, cy, { body: "has a spoiler" });
    const asViewer = asUser(t, viewer);
    await asViewer.mutation(api.privacy.block, { userId: ben });
    await asViewer.mutation(api.privacy.muteWord, { word: "spoiler" });

    await refresh(t);
    expect((await trending(t, viewer)).posts.map((p) => p._id)).toEqual([fromAna]);
    expect((await trending(t)).posts).toHaveLength(3);

    await asViewer.mutation(api.privacy.muteRepo, { owner: "acme", repo: "lib", muted: true });
    const muted = await trending(t, viewer);
    expect(muted.posts).toEqual([]);
    expect(muted.repos).toEqual([]);

    await refresh(t);
    const rows = await t.run((ctx) => ctx.db.query("trending").collect());
    expect(rows).toHaveLength(4);
  });

  it("keeps posts from the last 24 hours only", () => {
    const now = 100 * HOUR;
    const item = (id: number, ageHours: number) => ({
      id,
      createdAt: now - ageHours * HOUR,
      reactions: 0,
      replies: 0,
      reposts: 0,
      quotes: 0,
      bookmarks: 0,
      repo: { key: "k", owner: "o", repo: "r" },
    });
    expect(trendingPosts([item(1, 1), item(2, 25), item(3, 0)], now).map((p) => p.id)).toEqual([3, 1]);
    expect(trendingRepos([item(1, 1), item(2, 25), item(3, 24 * 8)], now)).toEqual([
      { key: "k", owner: "o", repo: "r", posts: 2, score: 2 },
    ]);
  });
});
