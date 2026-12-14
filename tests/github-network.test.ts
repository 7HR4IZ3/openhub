import { afterEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import {
  canScan,
  followAllLabel,
  githubAccountIds,
  networkPageUrl,
  SCAN_EVERY,
  starredNames,
  starredPageUrl,
} from "@/lib/github-network";
import { repoKey } from "@/lib/source";
import { asUser, makePost, makeUser, setup, type T } from "./helpers";

afterEach(() => {
  vi.useRealTimers();
});

async function githubIdOf(t: T, id: Id<"users">): Promise<string> {
  return (await t.run((ctx) => ctx.db.get(id)))!.githubId;
}

async function joinedFor(t: T, userId: Id<"users">) {
  return await t.run((ctx) =>
    ctx.db
      .query("notifications")
      .withIndex("by_user_kind", (q) => q.eq("userId", userId).eq("kind", "joined"))
      .collect(),
  );
}

describe("GitHub network helpers", () => {
  it("reads account ids from a page, once each", () => {
    expect(githubAccountIds([{ id: 7, login: "a" }, { id: 7 }, { id: 9 }, { id: "x" }, null, { id: -1 }])).toEqual([
      "7",
      "9",
    ]);
    expect(githubAccountIds({ message: "Not Found" })).toEqual([]);
  });

  it("builds page URLs and paces scans", () => {
    expect(networkPageUrl("ana", "following", 2)).toBe(
      "https://api.github.com/users/ana/following?per_page=100&page=2",
    );
    expect(canScan(null, 0)).toBe(true);
    expect(canScan(1000, 1000 + SCAN_EVERY - 1)).toBe(false);
    expect(canScan(1000, 1000 + SCAN_EVERY)).toBe(true);
    expect(followAllLabel(0)).toBe("Follow");
    expect(followAllLabel(3)).toBe("Follow 3");
  });

  it("reads public starred repositories only", () => {
    expect(
      starredNames([
        { full_name: "ana/tempo", private: false },
        { full_name: "ana/tempo", private: false },
        { full_name: "ana/secret", private: true },
        { full_name: "lantern-labs/wick.js", private: false },
        { full_name: "../etc", private: false },
        { full_name: "no-private-flag" },
      ]),
    ).toEqual(["ana/tempo", "lantern-labs/wick.js"]);
    expect(starredNames(null)).toEqual([]);
    expect(starredPageUrl("ana", 3)).toBe("https://api.github.com/users/ana/starred?per_page=100&page=3");
  });
});

describe("bringing a GitHub network over", () => {
  it("keeps the members you follow on GitHub and tells the ones who follow you", async () => {
    const t = setup();
    const ana = await makeUser(t, { login: "ana" });
    const kenji = await makeUser(t, { login: "kenji" });
    const maya = await makeUser(t, { login: "maya-r" });
    const theo = await makeUser(t, { login: "theo" });
    const [k, m, th] = [await githubIdOf(t, kenji), await githubIdOf(t, maya), await githubIdOf(t, theo)];
    // Theo turned the alert off.
    await t.run((ctx) => ctx.db.patch(theo, { alertsOff: ["joined"] }));

    const result = await t.mutation(internal.network.record, {
      userId: ana,
      following: [k, m, "999999", k],
      followers: [m, th, "888888"],
      announce: true,
    });
    expect(result).toEqual({ matched: 2, announced: 1 });

    const card = await asUser(t, ana).query(api.network.card, {});
    expect(card?.checked).toBe(true);
    expect(card?.people.map((p) => p.user.login)).toEqual(["kenji", "maya-r"]);

    const told = await joinedFor(t, maya);
    expect(told).toHaveLength(1);
    expect(told[0]!.actorIds).toEqual([ana]);
    expect(await joinedFor(t, theo)).toHaveLength(0);

    const inbox = await asUser(t, maya).query(api.notifications.list, {
      mentions: false,
      paginationOpts: { numItems: 10, cursor: null },
    });
    expect(inbox.page[0]).toMatchObject({ kind: "joined", viewerFollows: false });
    expect(inbox.page[0]!.actors[0]!.login).toBe("ana");
  });

  it("announces nobody for someone who opted out, and hides them from lists", async () => {
    const t = setup();
    const ana = await makeUser(t, { login: "ana" });
    const kenji = await makeUser(t, { login: "kenji" });
    await t.run((ctx) => ctx.db.patch(ana, { githubFindable: false }));
    const a = await githubIdOf(t, ana);
    const k = await githubIdOf(t, kenji);

    await t.mutation(internal.network.record, { userId: ana, following: [], followers: [k], announce: true });
    expect(await joinedFor(t, kenji)).toHaveLength(0);

    // Kenji follows Ana on GitHub, but she isn't findable: matched, never shown or followable.
    await t.mutation(internal.network.record, { userId: kenji, following: [a], followers: [], announce: false });
    expect((await asUser(t, kenji).query(api.network.card, {}))?.people).toEqual([]);
    expect(await asUser(t, kenji).mutation(api.network.followAll, { userIds: [ana] })).toBe(0);
  });

  it("leaves out people already followed, blocked or suspended", async () => {
    const t = setup();
    const ana = await makeUser(t, { login: "ana" });
    const kenji = await makeUser(t, { login: "kenji" });
    const maya = await makeUser(t, { login: "maya-r" });
    const theo = await makeUser(t, { login: "theo", suspendedAt: 1 });
    const ids = [await githubIdOf(t, kenji), await githubIdOf(t, maya), await githubIdOf(t, theo)];
    await t.mutation(internal.network.record, { userId: ana, following: ids, followers: [], announce: false });
    await asUser(t, ana).mutation(api.social.follow, { userId: kenji });
    await asUser(t, maya).mutation(api.privacy.block, { userId: ana });
    expect((await asUser(t, ana).query(api.network.card, {}))?.people).toEqual([]);
  });

  it("follows only the people on your own list", async () => {
    const t = setup();
    const ana = await makeUser(t, { login: "ana" });
    const kenji = await makeUser(t, { login: "kenji" });
    const maya = await makeUser(t, { login: "maya-r" });
    const stranger = await makeUser(t, { login: "stranger" });
    const ids = [await githubIdOf(t, kenji), await githubIdOf(t, maya)];
    await t.mutation(internal.network.record, { userId: ana, following: ids, followers: [], announce: false });

    const n = await asUser(t, ana).mutation(api.network.followAll, { userIds: [kenji, maya, stranger, ana] });
    expect(n).toBe(2);
    const follows = await t.run((ctx) =>
      ctx.db
        .query("follows")
        .withIndex("by_follower", (q) => q.eq("followerId", ana))
        .collect(),
    );
    expect(follows.map((f) => f.followeeId).sort()).toEqual([kenji, maya].sort());
    // Followed: the card has no one left.
    expect((await asUser(t, ana).query(api.network.card, {}))?.people).toEqual([]);
    await expect(
      asUser(t, ana).mutation(api.network.followAll, { userIds: Array(51).fill(kenji) as Id<"users">[] }),
    ).rejects.toThrow(/up to 50/);
  });

  it("offers to look until GitHub was read, and stays closed once dismissed", async () => {
    const t = setup();
    const ana = await makeUser(t, { login: "ana" });
    expect(await t.query(api.network.card, {})).toBeNull();
    expect(await asUser(t, ana).query(api.network.card, {})).toEqual({ checked: false, people: [], repos: [] });
    await asUser(t, ana).mutation(api.network.dismiss, {});
    expect(await asUser(t, ana).query(api.network.card, {})).toBeNull();
    // A later import keeps it closed.
    await t.mutation(internal.network.record, { userId: ana, following: [], followers: [], announce: false });
    expect(await asUser(t, ana).query(api.network.card, {})).toBeNull();
  });

  it("lets you opt out from your profile settings", async () => {
    const t = setup();
    const ana = await makeUser(t, { login: "ana" });
    expect(await asUser(t, ana).query(api.network.settings, {})).toEqual({ findable: true });
    await asUser(t, ana).mutation(api.users.updateProfile, { bio: null, website: null, githubFindable: false });
    expect(await asUser(t, ana).query(api.network.settings, {})).toEqual({ findable: false });
  });
});

describe("starred repositories", () => {
  it("offers the ones discussed here that you don't follow, and follows only those", async () => {
    const t = setup();
    const ana = await makeUser(t, { login: "ana" });
    const kenji = await makeUser(t, { login: "kenji" });
    await makePost(t, kenji, { repoKey: repoKey("ana", "tempo") });
    await makePost(t, kenji, { repoKey: repoKey("lantern-labs", "wick") });
    await makePost(t, kenji, { repoKey: repoKey("theo", "gone"), removedAt: 1, removedReason: "author" });
    await t.mutation(internal.network.record, {
      userId: ana,
      following: [],
      followers: [],
      starred: ["Ana/Tempo", "lantern-labs/wick", "theo/gone", "maya-r/quiet"],
      announce: false,
    });
    const card = await asUser(t, ana).query(api.network.card, {});
    expect(card?.repos.map((r) => `${r.owner}/${r.repo}`)).toEqual(["Ana/Tempo", "lantern-labs/wick"]);

    await asUser(t, ana).mutation(api.privacy.muteRepo, { owner: "lantern-labs", repo: "wick", muted: true });
    expect((await asUser(t, ana).query(api.network.card, {}))?.repos).toHaveLength(1);

    // Not starred, or starred but never discussed: not followed.
    const n = await asUser(t, ana).mutation(api.network.followRepos, {
      names: ["ana/tempo", "maya-r/quiet", "someone/else"],
    });
    expect(n).toBe(1);
    const status = await asUser(t, ana).query(api.repos.status, { owner: "ana", repo: "tempo" });
    expect(status).toEqual({ followerCount: 1, viewerFollows: true });
    expect((await asUser(t, ana).query(api.network.card, {}))?.repos).toEqual([]);
  });

  it("keeps earlier stars when a read leaves them out", async () => {
    const t = setup();
    const ana = await makeUser(t, { login: "ana" });
    const write = (starred?: string[]) =>
      t.mutation(internal.network.record, { userId: ana, following: [], followers: [], starred, announce: false });
    await write(["ana/tempo"]);
    await write(undefined);
    const row = await t.run((ctx) =>
      ctx.db
        .query("githubImports")
        .withIndex("by_user", (q) => q.eq("userId", ana))
        .unique(),
    );
    expect(row?.starred).toEqual(["ana/tempo"]);
  });
});

/** A fake GitHub: who each login follows and is followed by, by account id. */
function stubNetwork(lists: Record<string, { following?: number[]; followers?: number[]; starred?: string[] }>) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (input: string | URL) => {
    const url = String(input);
    calls.push(url);
    const stars = url.match(/^https:\/\/api\.github\.com\/users\/([^/]+)\/starred\?per_page=100&page=1$/);
    if (stars && lists[stars[1]!]?.starred) {
      return Response.json(lists[stars[1]!]!.starred!.map((full_name) => ({ full_name, private: false })));
    }
    const m = url.match(/^https:\/\/api\.github\.com\/users\/([^/]+)\/(following|followers)\?per_page=100&page=(\d+)$/);
    const entry = m ? lists[m[1]!] : undefined;
    if (!m || !entry) return new Response("", { status: 404 });
    const ids = entry[m[2] as "following" | "followers"] ?? [];
    const page = Number(m[3]);
    return Response.json(ids.slice((page - 1) * 100, page * 100).map((id) => ({ id, login: `u${id}` })));
  });
  return calls;
}

describe("reading GitHub", () => {
  it("imports and announces at sign-up", async () => {
    vi.useFakeTimers();
    const t = setup();
    const kenji = await makeUser(t, { login: "kenji" });
    const k = Number(await githubIdOf(t, kenji));
    const calls = stubNetwork({ ana: { following: [k, 5], followers: [k], starred: ["ana/tempo"] } });
    const ana = await t.mutation(internal.users.createUser, {
      method: { name: "github", profile: { id: "424242", login: "ana", emailVerified: false } },
    });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    // Following, followers, then stars.
    expect(calls).toHaveLength(3);
    const row = await t.run((ctx) =>
      ctx.db
        .query("githubImports")
        .withIndex("by_user", (q) => q.eq("userId", ana))
        .unique(),
    );
    expect(row?.starred).toEqual(["ana/tempo"]);
    expect((await asUser(t, ana).query(api.network.card, {}))?.people.map((p) => p.user.login)).toEqual(["kenji"]);
    expect(await joinedFor(t, kenji)).toHaveLength(1);
  });

  it("reads every page up to five, and lets a member look once a day without announcing", async () => {
    const t = setup();
    const ana = await makeUser(t, { login: "ana" });
    const kenji = await makeUser(t, { login: "kenji" });
    const k = Number(await githubIdOf(t, kenji));
    const many = Array.from({ length: 650 }, (_, i) => 100000 + i);
    const calls = stubNetwork({ ana: { following: [...many.slice(0, 250), k, ...many.slice(250)], followers: [k] } });

    expect(await asUser(t, ana).action(api.network.scan, {})).toEqual({ matched: 1 });
    // Five pages of following, none of followers, then stars.
    expect(calls.filter((c) => c.includes("/following?"))).toHaveLength(5);
    expect(calls.some((c) => c.includes("/followers?"))).toBe(false);
    expect(await joinedFor(t, kenji)).toHaveLength(0);
    await expect(asUser(t, ana).action(api.network.scan, {})).rejects.toThrow(/tomorrow/);
  });

  it("says so when GitHub doesn't answer", async () => {
    const t = setup();
    const ana = await makeUser(t, { login: "ana" });
    stubNetwork({});
    await expect(asUser(t, ana).action(api.network.scan, {})).rejects.toThrow(/didn't answer/);
    expect(await asUser(t, ana).query(api.network.card, {})).toEqual({ checked: false, people: [], repos: [] });
  });
});
