import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { ownerKeyRange } from "@/lib/owners";
import { asUser, makePost, makeUser, setup, type T } from "./helpers";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/github-user", () => ({
  userGithubToken: async () => "viewer-token",
  dropUserGithubToken: async () => {},
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

const about = (owner: string, repo: string) => ({ repoKey: `github:${owner}/${repo}` });

async function tour(t: T, ownerId: Id<"users">, slug: string, repoKey: string | null, listed = true) {
  return await t.run((ctx) =>
    ctx.db.insert("collections", {
      ownerId,
      title: slug,
      slug,
      description: null,
      visibility: listed ? "public" : "private",
      itemCount: 2,
      removedAt: null,
      heldAt: null,
      listed,
      isTour: true,
      tourRepo: repoKey
        ? { owner: repoKey.split(":")[1]!.split("/")[0]!, repo: repoKey.split("/")[1]!, repoKey }
        : null,
    }),
  );
}

describe("an owner's repoKey range", () => {
  it("matches the owner's repositories only", () => {
    const { lo, hi } = ownerKeyRange("AB");
    const inRange = (key: string) => key >= lo && key < hi;
    expect(inRange("github:ab/x")).toBe(true);
    expect(inRange("github:ab/zzz-last")).toBe(true);
    expect(inRange("github:abc/x")).toBe(false);
    expect(inRange("github:ab-c/x")).toBe(false);
    expect(inRange("github:a/x")).toBe(false);
    expect(inRange("github:ab")).toBe(false);
  });
});

describe("owners.discussion (F53 On OpenHub)", () => {
  it("counts top-level posts per repository of that owner only, busiest first", async () => {
    const t = setup();
    const ana = await makeUser(t);
    for (let i = 0; i < 3; i++) await makePost(t, ana, about("ab", "lib"));
    await makePost(t, ana, about("ab", "cli"));
    await makePost(t, ana, about("abc", "lib"));
    await makePost(t, ana, about("ab-c", "lib"));
    await makePost(t, ana, { ...about("ab", "cli"), isReply: true });
    await makePost(t, ana, { ...about("ab", "cli"), heldAt: Date.now() });
    await makePost(t, ana, { ...about("ab", "cli"), removedAt: Date.now(), removedReason: "moderator" });
    const d = await t.query(api.owners.discussion, { owner: "AB" });
    expect(d.repos.map((r) => [r.name, r.posts])).toEqual([
      ["ab/lib", 3],
      ["ab/cli", 1],
    ]);
    expect(d.posts).toHaveLength(4);
    expect(d.capped).toBe(false);
  });

  it("leaves out posts by people the viewer blocked, newest first", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const bo = await makeUser(t);
    const viewer = await makeUser(t);
    const first = await makePost(t, ana, { ...about("ab", "lib"), body: "first" });
    await makePost(t, bo, { ...about("ab", "lib"), body: "by bo" });
    const last = await makePost(t, ana, { ...about("ab", "cli"), body: "last" });
    await asUser(t, viewer).mutation(api.privacy.block, { userId: bo });
    const d = await asUser(t, viewer).query(api.owners.discussion, { owner: "ab" });
    expect(d.posts.map((p) => p._id)).toEqual([last, first]);
    // Counts aren't content: the blocked author's post still counts.
    expect(d.repos.find((r) => r.name === "ab/lib")?.posts).toBe(2);
  });

  it("answers nothing for a name that isn't a GitHub login", async () => {
    const t = setup();
    expect(await t.query(api.owners.discussion, { owner: "../x" })).toEqual({ repos: [], posts: [], capped: false });
  });
});

describe("tours.forOwner", () => {
  it("lists public tours of the owner's repositories only", async () => {
    const t = setup();
    const ana = await makeUser(t);
    await tour(t, ana, "how-lib-works", "github:ab/lib");
    await tour(t, ana, "cli-in-five", "github:ab/cli");
    await tour(t, ana, "private-one", "github:ab/lib", false);
    await tour(t, ana, "other-owner", "github:abc/lib");
    await tour(t, ana, "no-steps-yet", null);
    const tours = await t.query(api.tours.forOwner, { owner: "ab" });
    expect(tours.map((x) => x.slug).sort()).toEqual(["cli-in-five", "how-lib-works"]);
  });
});

describe("users.joined", () => {
  it("names the logins on OpenHub, in lower case", async () => {
    const t = setup();
    await makeUser(t, { login: "Ana" });
    await makeUser(t, { login: "gone", suspendedAt: Date.now() });
    expect(await t.query(api.users.joined, { logins: ["ana", "gone", "nobody"] })).toEqual(["ana"]);
  });
});

describe("getPublicMembers", () => {
  it("lists public members with the server token, page by page", async () => {
    const urls: { url: string; auth: string | null }[] = [];
    vi.stubGlobal("fetch", async (input: string | URL, init?: RequestInit) => {
      const url = String(input);
      urls.push({ url, auth: ((init?.headers ?? {}) as Record<string, string>).Authorization ?? null });
      const page = Number(new URL(url).searchParams.get("page"));
      const n = page === 1 ? 30 : 4;
      return Response.json(Array.from({ length: n }, (_, i) => ({ login: `m${page}-${i}`, avatar_url: "" })));
    });
    const { getPublicMembers } = await import("@/lib/github");
    const one = await getPublicMembers("tokio-rs", 1);
    expect(one.members).toHaveLength(30);
    expect(one.more).toBe(true);
    const two = await getPublicMembers("tokio-rs", 2);
    expect(two.members).toHaveLength(34);
    expect(two.more).toBe(false);
    expect(urls[0]!.url).toContain("/orgs/tokio-rs/public_members?per_page=30&page=1");
    expect(urls.every((u) => u.auth === null)).toBe(true);
    await expect(getPublicMembers("not a login", 1)).rejects.toThrow("Not found");
  });
});
