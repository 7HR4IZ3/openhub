import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "@/convex/_generated/api";
import type { Doc, Id } from "@/convex/_generated/dataModel";
import { TAG_MAX, tagRanks, type TagCandidate } from "@/convex/ranking";
import { repoKey } from "@/lib/source";
import { asUser, makePost, makeUser, ref, setup, type T } from "./helpers";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

function about(owner: string, repo: string) {
  return {
    repoKey: repoKey(owner, repo),
    sources: [
      {
        kind: "lines" as const,
        provider: "github" as const,
        language: "rust",
        code: "x",
        license: null,
        ...ref("src/a.rs", 1, 1, owner, repo),
      },
    ],
  };
}

/** A top-level post with tags, as the posts trigger would tag it. */
async function tagged(
  t: T,
  authorId: Id<"users">,
  tags: string[],
  fields: Partial<Omit<Doc<"posts">, "_id" | "_creationTime" | "authorId">> = {},
) {
  const id = await makePost(t, authorId, fields);
  const at = fields.createdAt ?? Date.now();
  await t.run(async (ctx) => {
    for (const tag of tags) await ctx.db.insert("postTags", { tag, postId: id, at });
  });
  return id;
}

async function refresh(t: T) {
  return await t.action(internal.tags.refreshRanks, {});
}

function as(t: T, viewer: Id<"users"> | null) {
  return viewer ? asUser(t, viewer) : t;
}

async function lists(t: T, tag: string, viewer: Id<"users"> | null = null) {
  const q = as(t, viewer);
  const [top, repos, people] = await Promise.all([
    q.query(api.tags.top, { tag }),
    q.query(api.tags.repos, { tag }),
    q.query(api.tags.people, { tag }),
  ]);
  return {
    top: top.map((p) => p._id),
    repos: repos.map((r) => `${r.owner}/${r.repo}:${r.posts}`),
    people: people.map((p) => `${p.user.login}:${p.posts}`),
  };
}

describe("tag page lists (F36)", () => {
  it("ranks a tag's top posts, active repositories and people over 30 days", async () => {
    const t = setup();
    const ana = await makeUser(t, { login: "ana" });
    const ben = await makeUser(t, { login: "ben" });
    const now = Date.now();
    const quiet = await tagged(t, ana, ["t:rust"], { ...about("tokio-rs", "tokio") });
    const loved = await tagged(t, ben, ["t:rust", "l:rust"], {
      ...about("tokio-rs", "tokio"),
      reactionTotal: 12,
      replyCount: 3,
      createdAt: now - 5 * DAY,
    });
    const fresh = await tagged(t, ana, ["t:rust"], { ...about("serde-rs", "serde"), reactionTotal: 2 });
    // Older than 30 days: in no list.
    await tagged(t, ben, ["t:rust"], { ...about("old", "crate"), reactionTotal: 99, createdAt: now - 31 * DAY });

    expect(await refresh(t)).toEqual({ tags: 2 });
    const rust = await lists(t, "t:rust");
    expect(rust.top).toEqual([loved, fresh, quiet]);
    expect(rust.repos).toEqual(["tokio-rs/tokio:2", "serde-rs/serde:1"]);
    expect(rust.people).toEqual(["ana:2", "ben:1"]);
    expect((await lists(t, "l:rust")).top).toEqual([loved]);
    expect(await lists(t, "t:go")).toEqual({ top: [], repos: [], people: [] });
  });

  it("leaves out held and removed posts and suspended authors", async () => {
    const t = setup();
    const ana = await makeUser(t, { login: "ana" });
    const sus = await makeUser(t, { login: "sus", suspendedAt: Date.now() });
    const kept = await tagged(t, ana, ["t:cli"]);
    await tagged(t, ana, ["t:cli"], { heldAt: Date.now() });
    await tagged(t, ana, ["t:cli"], { removedAt: Date.now(), removedReason: "author" });
    await tagged(t, sus, ["t:cli"], { ...about("acme", "lib"), reactionTotal: 50 });

    await refresh(t);
    expect(await lists(t, "t:cli")).toEqual({ top: [kept], repos: [], people: ["ana:1"] });

    // Held after the refresh: hidden when read, before the next one.
    await t.run((ctx) => ctx.db.patch(kept, { heldAt: Date.now() }));
    expect((await lists(t, "t:cli")).top).toEqual([]);
  });

  it("applies the viewer's blocks and muted repositories", async () => {
    const t = setup();
    const ana = await makeUser(t, { login: "ana" });
    const ben = await makeUser(t, { login: "ben" });
    const viewer = await makeUser(t);
    const fromAna = await tagged(t, ana, ["t:cli"], { ...about("acme", "lib") });
    const fromBen = await tagged(t, ben, ["t:cli"], { reactionTotal: 5 });
    await asUser(t, viewer).mutation(api.privacy.block, { userId: ben });
    await asUser(t, viewer).mutation(api.privacy.muteRepo, { owner: "acme", repo: "lib", muted: true });

    await refresh(t);
    expect(await lists(t, "t:cli")).toEqual({
      top: [fromBen, fromAna],
      repos: ["acme/lib:1"],
      people: ["ben:1", "ana:1"],
    });
    expect(await lists(t, "t:cli", viewer)).toEqual({ top: [], repos: [], people: ["ana:1"] });
  });

  it("replaces each refresh and drops tags that leave the window", async () => {
    const t = setup();
    const ana = await makeUser(t);
    await tagged(t, ana, ["t:cli", "t:parsing"]);
    await refresh(t);
    const first = await t.run((ctx) => ctx.db.query("tagRanks").collect());
    expect(first).toHaveLength(4);

    vi.advanceTimersByTime(31 * DAY);
    await tagged(t, ana, ["t:cli"]);
    await refresh(t);
    const rows = await t.run((ctx) => ctx.db.query("tagRanks").collect());
    expect(new Set(rows.map((r) => r.tag))).toEqual(new Set(["t:cli"]));
    expect(rows).toHaveLength(2);
  });

  it("ranks only the busiest tags", () => {
    const now = 40 * DAY;
    const items: TagCandidate<number, string>[] = [];
    for (let i = 0; i < TAG_MAX + 5; i++) {
      const posts = i < 5 ? 1 : 2;
      for (let j = 0; j < posts; j++) {
        items.push({
          id: i * 10 + j,
          authorId: "a",
          createdAt: now - HOUR,
          reactions: 0,
          replies: 0,
          reposts: 0,
          quotes: 0,
          bookmarks: 0,
          repo: null,
          tags: [`t:tag${i}`],
        });
      }
    }
    const ranks = tagRanks(items, now);
    expect(ranks).toHaveLength(TAG_MAX);
    expect(ranks.some((r) => r.tag === "t:tag0")).toBe(false);
  });
});
