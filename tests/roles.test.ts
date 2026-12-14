import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { decideRole, roleLabel, ROLE_REFRESH_MS, ROLE_RETRY_MS } from "@/lib/roles";
import { asUser, drain, lines, makeUser, page, ref, setup, stubGitHub, type T } from "./helpers";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

type Repo = { ownerId: number; ownerType: "User" | "Organization"; members?: string[]; contributors?: number[] };

/**
 * A fake GitHub for maintainer badges: each `owner/repo` has an owner account,
 * public org members by login and top contributors by id. `down` makes every
 * API call answer 502. Files come from `stubGitHub`, so posts can quote code.
 */
function github(repos: Record<string, Repo>, state = { down: false }) {
  stubGitHub({ "acme/lib/src/a.ts": lines(20), "other/app/x.ts": lines(10) });
  const inner = globalThis.fetch;
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (input: string | URL) => {
    const url = String(input);
    if (!url.startsWith("https://api.github.com/")) return inner(input);
    calls.push(url);
    if (state.down) return new Response("", { status: 502 });
    const repo = url.match(/\/repos\/([^/]+)\/([^/]+)$/);
    if (repo && repos[`${repo[1]}/${repo[2]}`]) {
      const r = repos[`${repo[1]}/${repo[2]}`]!;
      return Response.json({
        name: repo[2],
        private: false,
        license: { spdx_id: "MIT" },
        owner: { id: r.ownerId, login: repo[1], type: r.ownerType },
      });
    }
    const member = url.match(/\/orgs\/([^/]+)\/public_members\/([^/]+)$/);
    if (member) {
      const r = Object.entries(repos).find(([k]) => k.startsWith(`${member[1]}/`))?.[1];
      return new Response(null, { status: r?.members?.includes(member[2]!) ? 204 : 404 });
    }
    const list = url.match(/\/repos\/([^/]+)\/([^/]+)\/contributors/);
    if (list) return Response.json((repos[`${list[1]}/${list[2]}`]?.contributors ?? []).map((id) => ({ id })));
    return inner(input);
  });
  return { calls, state };
}

async function post(t: T, userId: Id<"users">, owner = "acme", repo = "lib", path = "src/a.ts") {
  return await asUser(t, userId).action(api.posts.publish, {
    body: "Look at this",
    sources: [ref(path, 1, 3, owner, repo)],
    replyToId: null,
    quoteOfId: null,
  });
}

async function roleOn(t: T, postId: Id<"posts">) {
  return (await t.query(api.posts.get, { postId }))?.authorRole ?? null;
}

/** The GitHub account id `makeUser` gave someone. */
async function githubId(t: T, userId: Id<"users">) {
  return Number((await t.run((ctx) => ctx.db.get(userId)))!.githubId);
}

describe("deciding a role", () => {
  const base = {
    githubId: "7",
    repoPrivate: false,
    repoOwnerId: "1",
    repoOwnerType: "User",
    publicMember: null,
    contributorIds: null,
  };

  it("owner, public org member, top contributor, or nothing", () => {
    expect(decideRole({ ...base, repoOwnerId: "7" })).toBe("owner");
    expect(decideRole({ ...base, repoOwnerType: "Organization", publicMember: true })).toBe("member");
    expect(decideRole({ ...base, publicMember: true })).toBeNull();
    expect(decideRole({ ...base, contributorIds: ["3", "7"] })).toBe("contributor");
    expect(decideRole({ ...base, contributorIds: ["3"] })).toBeNull();
  });

  it("never for a private repository", () => {
    expect(decideRole({ ...base, repoPrivate: true, repoOwnerId: "7" })).toBeNull();
  });

  it("labels each role", () => {
    expect(roleLabel("owner", "acme/lib")).toBe("Maintainer of acme/lib");
    expect(roleLabel("member", "acme/lib")).toBe("Maintainer of acme/lib, as a member of acme");
    expect(roleLabel("contributor", "acme/lib")).toBe("Top contributor to acme/lib");
  });
});

describe("maintainer badges", () => {
  it("shows the owner's badge on their posts about that repository only", async () => {
    const t = setup();
    const ana = await makeUser(t, { login: "ana" });
    github({
      "acme/lib": { ownerId: await githubId(t, ana), ownerType: "User" },
      "other/app": { ownerId: 999, ownerType: "User" },
    });
    const onLib = await post(t, ana);
    const onApp = await post(t, ana, "other", "app", "x.ts");
    expect(await roleOn(t, onLib)).toBeNull();
    await drain(t);
    expect(await roleOn(t, onLib)).toEqual({ role: "owner", repo: "acme/lib" });
    expect(await roleOn(t, onApp)).toBeNull();
  });

  it("knows public org members and top contributors", async () => {
    const t = setup();
    const ana = await makeUser(t, { login: "ana" });
    const bo = await makeUser(t, { login: "bo" });
    const cy = await makeUser(t, { login: "cy" });
    github({
      "acme/lib": { ownerId: 999, ownerType: "Organization", members: ["ana"], contributors: [await githubId(t, bo)] },
    });
    const [a, b, c] = [await post(t, ana), await post(t, bo), await post(t, cy)];
    await drain(t);
    expect((await roleOn(t, a))?.role).toBe("member");
    expect((await roleOn(t, b))?.role).toBe("contributor");
    expect(await roleOn(t, c)).toBeNull();

    const people = await t.query(api.repos.people, { owner: "acme", repo: "lib", paginationOpts: page });
    const roles = Object.fromEntries(people.page.map((p) => [p.user.login, p.role]));
    expect(roles).toEqual({ ana: "member", bo: "contributor", cy: null });
  });

  it("asks GitHub once for a burst of posts", async () => {
    const t = setup();
    const ana = await makeUser(t, { login: "ana" });
    const { calls } = github({ "acme/lib": { ownerId: await githubId(t, ana), ownerType: "User" } });
    await post(t, ana);
    await post(t, ana);
    // Publishing reads the repository's metadata itself; the role check comes after.
    const before = calls.length;
    await drain(t);
    expect(calls.slice(before).filter((u) => u.endsWith("/repos/acme/lib"))).toHaveLength(1);
  });

  it("keeps the last answer when GitHub is down and is due again within the hour", async () => {
    const t = setup();
    const ana = await makeUser(t, { login: "ana" });
    const { state } = github({ "acme/lib": { ownerId: await githubId(t, ana), ownerType: "User" } });
    const id = await post(t, ana);
    await drain(t);
    expect((await roleOn(t, id))?.role).toBe("owner");

    state.down = true;
    vi.setSystemTime(Date.now() + ROLE_REFRESH_MS + 1);
    expect(await t.action(internal.roles.refresh, {})).toBe(1);
    expect((await roleOn(t, id))?.role).toBe("owner");
    // Not due yet, then due an hour later.
    expect(await t.action(internal.roles.refresh, {})).toBe(0);
    state.down = false;
    vi.setSystemTime(Date.now() + ROLE_RETRY_MS + 1);
    expect(await t.action(internal.roles.refresh, {})).toBe(1);
  });

  it("drops a badge a week later when GitHub no longer says so", async () => {
    const t = setup();
    const ana = await makeUser(t, { login: "ana" });
    const repos = { "acme/lib": { ownerId: 999, ownerType: "User" as const, contributors: [await githubId(t, ana)] } };
    github(repos);
    const id = await post(t, ana);
    await drain(t);
    expect((await roleOn(t, id))?.role).toBe("contributor");

    repos["acme/lib"].contributors = [];
    expect(await t.action(internal.roles.refresh, {})).toBe(0);
    vi.setSystemTime(Date.now() + ROLE_REFRESH_MS + 1);
    expect(await t.action(internal.roles.refresh, {})).toBe(1);
    expect(await roleOn(t, id)).toBeNull();
  });
});
