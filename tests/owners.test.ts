import { afterEach, describe, expect, test, vi } from "vitest";
import {
  filterOwnerRepos,
  isGitHubLogin,
  needsSearch,
  ownerLanguages,
  ownerParamString,
  ownerSearchQuery,
  ownerTabs,
  ownerWebsite,
  parseOwnerParams,
} from "@/lib/owners";
import { swapTarget } from "@/lib/source";

vi.mock("server-only", () => ({}));
// A signed-in viewer with their own token: owner pages must never use it.
vi.mock("@/lib/github-user", () => ({
  userGithubToken: async () => "viewer-token",
  dropUserGithubToken: async () => {},
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("owner page parameters", () => {
  test("reads tab, sort, type, language, finder text and page, ignoring junk", () => {
    expect(parseOwnerParams({})).toEqual({
      tab: null,
      sort: "pushed",
      type: "all",
      lang: null,
      q: null,
      page: 1,
      year: null,
    });
    expect(
      parseOwnerParams({ tab: "repositories", sort: "stars", type: "forks", lang: "C++", q: " tokio ", page: "3" }),
    ).toMatchObject({ tab: "repositories", sort: "stars", type: "forks", lang: "C++", q: "tokio", page: 3 });
    expect(parseOwnerParams({ tab: "secret", sort: "size", type: "private", page: "-4" })).toMatchObject({
      tab: null,
      sort: "pushed",
      type: "all",
      page: 1,
    });
    expect(parseOwnerParams({ page: "999" }).page).toBe(10);
    // Too short to search, or trying to add its own qualifiers.
    expect(parseOwnerParams({ q: "ab" }).q).toBeNull();
    expect(parseOwnerParams({ q: "x user:other" }).q).toBeNull();
    expect(parseOwnerParams({ lang: "<script>" }).lang).toBeNull();
    expect(parseOwnerParams({ year: "2019" }).year).toBe(2019);
    expect(parseOwnerParams({ year: "1999" }).year).toBeNull();
  });

  test("writes only what differs from the defaults", () => {
    expect(ownerParamString({ tab: null, sort: "pushed", type: "all", page: 1 })).toBe("");
    expect(ownerParamString({ tab: "repositories", sort: "stars", lang: "Go", page: 2 })).toBe(
      "?tab=repositories&lang=Go&sort=stars&page=2",
    );
    expect(parseOwnerParams(Object.fromEntries(new URLSearchParams("q=a%20b&type=archived")))).toMatchObject({
      q: "a b",
      type: "archived",
    });
  });

  test("tabs: Contributions for people, People for organizations", () => {
    expect(ownerTabs("User")).toEqual(["overview", "repositories", "contributions", "openhub"]);
    expect(ownerTabs("Organization")).toEqual(["overview", "repositories", "people", "openhub"]);
  });
});

describe("finding an owner's repositories", () => {
  const repos = [
    { name: "a", private: false, fork: false, archived: false, language: "Rust" },
    { name: "b", private: false, fork: true, archived: false, language: "Go" },
    { name: "c", private: false, fork: false, archived: true, language: "rust" },
    { name: "d", private: true, fork: false, archived: false, language: "Rust" },
  ];
  const names = (list: { name: string }[]) => list.map((r) => r.name);

  test("never keeps a private repository", () => {
    expect(names(filterOwnerRepos(repos, { type: "all", lang: null }))).toEqual(["a", "b", "c"]);
  });

  test("filters by type and language", () => {
    expect(names(filterOwnerRepos(repos, { type: "sources", lang: null }))).toEqual(["a", "c"]);
    expect(names(filterOwnerRepos(repos, { type: "forks", lang: null }))).toEqual(["b"]);
    expect(names(filterOwnerRepos(repos, { type: "archived", lang: null }))).toEqual(["c"]);
    expect(names(filterOwnerRepos(repos, { type: "all", lang: "Rust" }))).toEqual(["a", "c"]);
  });

  test("searches only when the order or the finder needs it", () => {
    expect(needsSearch({ sort: "pushed", q: null })).toBe(false);
    expect(needsSearch({ sort: "name", q: null })).toBe(false);
    expect(needsSearch({ sort: "stars", q: null })).toBe(true);
    expect(needsSearch({ sort: "pushed", q: "tok" })).toBe(true);
  });

  test("builds the search within the owner", () => {
    expect(ownerSearchQuery("tokio-rs", "Organization", { q: "tok", type: "all", lang: null })).toBe(
      "tok in:name org:tokio-rs fork:true",
    );
    expect(ownerSearchQuery("ana", "User", { q: null, type: "sources", lang: "C++" })).toBe('user:ana language:"C++"');
    expect(ownerSearchQuery("ana", "User", { q: null, type: "forks", lang: null })).toBe("user:ana fork:only");
    expect(ownerSearchQuery("ana", "User", { q: null, type: "archived", lang: "Go" })).toBe(
      "user:ana archived:true language:Go",
    );
  });

  test("lists the owner's languages, most used first", () => {
    expect(
      ownerLanguages([{ language: "Go" }, { language: "Rust" }, { language: "Rust" }, { language: null }]),
    ).toEqual(["Rust", "Go"]);
  });
});

describe("owner details", () => {
  test("websites are links only when they look like one", () => {
    expect(ownerWebsite("tokio.rs")).toEqual({ href: "https://tokio.rs/", label: "tokio.rs" });
    expect(ownerWebsite("https://ana.dev/blog/")).toEqual({ href: "https://ana.dev/blog/", label: "ana.dev/blog" });
    expect(ownerWebsite("javascript:alert(1)")).toBeNull();
    expect(ownerWebsite("localhost")).toBeNull();
    expect(ownerWebsite("")).toBeNull();
    expect(ownerWebsite(null)).toBeNull();
  });

  test("GitHub logins", () => {
    for (const ok of ["a", "tokio-rs", "A1-b2", "x".repeat(39)]) expect(isGitHubLogin(ok), ok).toBe(true);
    for (const bad of ["", "-a", "a-", "a--b", "a.b", "a_b", "x".repeat(40), "robots.txt"]) {
      expect(isGitHubLogin(bad), bad).toBe(false);
    }
  });

  test("links in: a bare /<owner> opens the owner's page", () => {
    expect(swapTarget("/tokio-rs")).toBe("/repos/tokio-rs");
    expect(swapTarget("/explore")).toBeNull();
    expect(swapTarget("/digest")).toBeNull();
    expect(swapTarget("/favicon.ico")).toBeNull();
  });
});

describe("GitHub calls for owners", () => {
  type Call = { url: string; auth: string | null };

  function github(answers: Record<string, unknown>) {
    const calls: Call[] = [];
    vi.stubGlobal("fetch", async (input: string | URL, init?: RequestInit) => {
      const url = String(input);
      const headers = (init?.headers ?? {}) as Record<string, string>;
      calls.push({ url, auth: headers.Authorization ?? null });
      const path = url.replace(/^https:\/\/api\.github\.com/, "");
      const key = Object.keys(answers).find((k) => path.startsWith(k));
      return key ? Response.json(answers[key]) : new Response("", { status: 404 });
    });
    return calls;
  }

  const raw = (name: string, extra: Record<string, unknown> = {}) => ({
    name,
    full_name: `ana/${name}`,
    owner: { login: "ana", avatar_url: "a.png" },
    description: null,
    stargazers_count: 1,
    forks_count: 0,
    language: "Rust",
    license: null,
    default_branch: "main",
    pushed_at: "2026-01-01T00:00:00Z",
    homepage: null,
    private: false,
    archived: false,
    fork: false,
    ...extra,
  });

  test("an organization's profile adds its description; only the server token is used", async () => {
    vi.stubEnv("GITHUB_API_TOKEN", "server-token");
    const calls = github({
      "/users/tokio-rs": {
        login: "tokio-rs",
        type: "Organization",
        name: "Tokio",
        avatar_url: "t.png",
        bio: null,
        company: null,
        location: null,
        blog: "tokio.rs",
        followers: 0,
        following: 0,
        public_repos: 40,
        created_at: "2016-01-01T00:00:00Z",
      },
      "/orgs/tokio-rs": { login: "tokio-rs", description: "Async Rust", blog: "https://tokio.rs" },
    });
    const { getOwner } = await import("@/lib/github");
    const owner = await getOwner("tokio-rs");
    expect(owner).toMatchObject({
      kind: "Organization",
      name: "Tokio",
      bio: "Async Rust",
      blog: "https://tokio.rs",
      followers: null,
      publicRepos: 40,
    });
    expect(calls.map((c) => c.auth)).toEqual(["Bearer server-token", "Bearer server-token"]);
  });

  test("a missing account is not found, and an invalid login never reaches GitHub", async () => {
    const calls = github({});
    const { getOwner } = await import("@/lib/github");
    await expect(getOwner("nobody-here")).rejects.toThrow("Not found");
    await expect(getOwner("../etc")).rejects.toThrow("Not found");
    expect(calls).toHaveLength(1);
  });

  test("a listing drops private repositories and filters as it comes", async () => {
    const calls = github({
      "/users/ana/repos": [
        raw("a"),
        raw("secret", { private: true }),
        raw("fork", { fork: true }),
        raw("old", { archived: true }),
      ],
    });
    const { ownerRepos } = await import("@/lib/github");
    const owner = { login: "ana", kind: "User" as const };
    const all = await ownerRepos(owner, { sort: "pushed", type: "all", lang: null, q: null, page: 1 });
    expect(all.repos.map((r) => r.name)).toEqual(["a", "fork", "old"]);
    expect(all.more).toBe(false);
    expect(all.repos[1]!.fork).toBe(true);
    const sources = await ownerRepos(owner, { sort: "name", type: "sources", lang: null, q: null, page: 1 });
    expect(sources.repos.map((r) => r.name)).toEqual(["a", "old"]);
    expect(calls[0]!.url).toContain("/users/ana/repos?type=owner&sort=pushed&direction=desc&per_page=100&page=1");
    expect(calls[1]!.url).toContain("sort=full_name&direction=asc");
    // No token on the server and none borrowed from the viewer.
    expect(calls.every((c) => c.auth === null)).toBe(true);
  });

  test("stars and the finder go through search within the owner", async () => {
    const calls = github({
      "/search/repositories": { total_count: 45, items: [raw("big"), raw("hidden", { private: true })] },
    });
    const { ownerRepos } = await import("@/lib/github");
    const found = await ownerRepos(
      { login: "tokio-rs", kind: "Organization" },
      { sort: "stars", type: "all", lang: null, q: null, page: 1 },
    );
    expect(found.repos.map((r) => r.name)).toEqual(["big"]);
    expect(found.more).toBe(true);
    expect(decodeURIComponent(calls[0]!.url)).toContain("q=org:tokio-rs fork:true&sort=stars&order=desc&per_page=30");
  });
});
