import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { repoKey } from "@/lib/source";
import { asUser, drain, lines, makePost, makeUser, page, ref, setup, stubGitHub, type T } from "./helpers";

beforeEach(() => {
  vi.useFakeTimers();
  stubGitHub({ "acme/lib/src/a.ts": lines(40), "acme/lib/src/b.ts": lines(10), "acme/lib/README.md": lines(5) });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const REPO = { owner: "acme", repo: "lib" };

async function publish(t: T, userId: Id<"users">, sources: ReturnType<typeof ref>[], body = "Look") {
  const id = await asUser(t, userId).action(api.posts.publish, { body, sources, replyToId: null, quoteOfId: null });
  await drain(t);
  return id;
}

async function heat(t: T) {
  const rows = await t.query(api.repos.fileHeat, REPO);
  return Object.fromEntries(rows.map((r) => [r.path, r.posts]));
}

async function people(t: T, viewer: Id<"users"> | null = null) {
  const res = await (viewer ? asUser(t, viewer) : t).query(api.repos.people, { ...REPO, paginationOpts: page });
  return res.page.map((e) => `${e.user.login}:${e.posts}`);
}

const target = (id: Id<"posts">) => ({ kind: "post" as const, id });

describe("repository hub counters", () => {
  it("count each post once per file, and follow deletes and removals", async () => {
    const t = setup();
    const ana = await makeUser(t, { login: "ana" });
    const ben = await makeUser(t, { login: "ben" });
    const mod = await makeUser(t, { login: "mod", role: "moderator" });
    const one = await publish(t, ana, [ref("src/a.ts", 3, 5), ref("src/a.ts", 10, 12), ref("src/b.ts", 1, 2)]);
    const two = await publish(t, ben, [ref("src/a.ts", 1, 1)]);
    expect(await heat(t)).toEqual({ "src/a.ts": 2, "src/b.ts": 1 });
    expect(await people(t)).toEqual(expect.arrayContaining(["ana:1", "ben:1"]));

    await asUser(t, ana).mutation(api.posts.remove, { postId: one });
    await drain(t);
    expect(await heat(t)).toEqual({ "src/a.ts": 1 });
    expect(await people(t)).toEqual(["ben:1"]);

    await asUser(t, mod).mutation(api.moderation.act, { target: target(two), action: "remove", note: null });
    expect(await heat(t)).toEqual({});
    expect(await people(t)).toEqual([]);
    await asUser(t, mod).mutation(api.moderation.act, { target: target(two), action: "restore", note: null });
    expect(await heat(t)).toEqual({ "src/a.ts": 1 });
    expect(await people(t)).toEqual(["ben:1"]);
  });

  it("counts a held post only once it is approved", async () => {
    const t = setup();
    const ana = await makeUser(t, { login: "ana" });
    const mod = await makeUser(t, { login: "mod", role: "moderator" });
    const held = await publish(
      t,
      ana,
      [ref("src/a.ts", 1, 1)],
      "x https://a.dev https://b.dev https://c.dev https://d.dev",
    );
    expect(await heat(t)).toEqual({});
    await asUser(t, mod).mutation(api.moderation.act, { target: target(held), action: "approve", note: null });
    await drain(t);
    expect(await heat(t)).toEqual({ "src/a.ts": 1 });
    expect(await people(t)).toEqual(["ana:1"]);
  });

  it("migrations count older posts, and running them again changes nothing", async () => {
    const t = setup();
    const ana = await makeUser(t, { login: "ana" });
    const ben = await makeUser(t, { login: "ben" });
    const source = (path: string) => ({
      kind: "lines" as const,
      provider: "github" as const,
      language: "typescript",
      code: "x",
      license: null,
      ...ref(path, 1, 2),
    });
    const key = repoKey("acme", "lib");
    await makePost(t, ana, { repoKey: key, sources: [source("src/a.ts"), source("src/b.ts")] });
    await makePost(t, ana, { repoKey: key, sources: [source("src/a.ts")] });
    await makePost(t, ben, { repoKey: key, sources: [source("src/a.ts")] });
    await makePost(t, ben, { repoKey: key, sources: [source("src/b.ts")], removedAt: Date.now() });
    await t.mutation(internal.migrations.run, { fn: "migrations:codeRefsBackfill" });
    await drain(t);
    expect(await heat(t)).toEqual({});

    for (let i = 0; i < 2; i++) {
      await t.mutation(internal.migrations.run, { fn: "migrations:fileStats", cursor: null });
      await drain(t);
      await t.mutation(internal.migrations.run, { fn: "migrations:repoPeople", cursor: null });
      await drain(t);
      expect(await heat(t)).toEqual({ "src/a.ts": 3, "src/b.ts": 1 });
      expect(await people(t)).toEqual(["ana:2", "ben:1"]);
    }
  });
});

describe("repository hub lists", () => {
  it("people leave out suspended accounts and anyone blocked either way", async () => {
    const t = setup();
    const ana = await makeUser(t, { login: "ana" });
    const ben = await makeUser(t, { login: "ben" });
    const cy = await makeUser(t, { login: "cy" });
    const viewer = await makeUser(t, { login: "viewer" });
    await publish(t, ana, [ref("src/a.ts", 1, 1)]);
    await publish(t, ana, [ref("src/a.ts", 2, 2)]);
    await publish(t, ben, [ref("src/a.ts", 3, 3)]);
    await publish(t, cy, [ref("src/a.ts", 4, 4)]);
    expect(await people(t)).toEqual([
      "ana:2",
      expect.stringMatching(/^(ben|cy):1$/),
      expect.stringMatching(/^(ben|cy):1$/),
    ]);

    await asUser(t, viewer).mutation(api.privacy.block, { userId: ben });
    await asUser(t, cy).mutation(api.privacy.block, { userId: viewer });
    await t.run((ctx) => ctx.db.patch(ana, { suspendedAt: Date.now() }));
    expect(await people(t, viewer)).toEqual([]);
    expect((await people(t)).sort()).toEqual(["ben:1", "cy:1"]);
  });

  it("followers come from repository follows", async () => {
    const t = setup();
    const ana = await makeUser(t, { login: "ana" });
    const ben = await makeUser(t, { login: "ben" });
    await t.run(async (ctx) => {
      for (const userId of [ana, ben]) await ctx.db.insert("repoFollows", { userId, repoKey: repoKey("acme", "lib") });
    });
    const res = await asUser(t, ana).query(api.repos.followers, { ...REPO, paginationOpts: page });
    expect(res.page.map((e) => [e.user.login, e.posts, e.isViewer])).toEqual([
      ["ben", null, false],
      ["ana", null, true],
    ]);
  });

  it("Top ranks a repository's posts by engagement, not age", async () => {
    const t = setup();
    const ana = await makeUser(t, { login: "ana" });
    const ben = await makeUser(t, { login: "ben" });
    const cy = await makeUser(t, { login: "cy" });
    const old = await publish(t, ana, [ref("src/a.ts", 1, 1)], "old");
    const mid = await publish(t, ana, [ref("src/a.ts", 2, 2)], "mid");
    const fresh = await publish(t, ana, [ref("src/a.ts", 3, 3)], "fresh");
    await asUser(t, ben).mutation(api.social.react, { postId: old, kind: "like" });
    await asUser(t, cy).mutation(api.social.react, { postId: old, kind: "like" });
    await asUser(t, ben).mutation(api.social.setBookmark, { postId: mid, saved: true });
    const top = await t.query(api.posts.topByRepo, REPO);
    expect(top.map((p) => p._id)).toEqual([old, mid, fresh]);
  });
});
