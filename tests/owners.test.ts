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
  sponsorsUrl,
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
    expect(ownerTabs("User")).toEqual(["overview", "repositories", "contributions", "activity", "openhub"]);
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

describe("Overview (6.2)", () => {
  test("the profile README's location depends on the account type", async () => {
    const { profileReadmeLocation } = await import("@/lib/owners");
    expect(profileReadmeLocation("ana", "User")).toEqual({ repo: "ana", path: "README.md", dir: "" });
    expect(profileReadmeLocation("tokio-rs", "Organization")).toEqual({
      repo: ".github",
      path: "profile/README.md",
      dir: "profile",
    });
  });

  test("pinned when anything is pinned, else the popular ones, at most six", async () => {
    const { choosePinned } = await import("@/lib/owners");
    const r = (name: string) => ({ name });
    const many = ["a", "b", "c", "d", "e", "f", "g"].map(r);
    expect(choosePinned([r("p")], many)).toEqual({ title: "Pinned", repos: [r("p")] });
    expect(choosePinned([], many)).toEqual({ title: "Popular repositories", repos: many.slice(0, 6) });
    expect(choosePinned(null, [])).toEqual({ title: "Popular repositories", repos: [] });
  });

  const graphRepo = (name: string, extra: Record<string, unknown> = {}) => ({
    name,
    owner: { login: "ana", avatarUrl: "a.png" },
    description: "d",
    stargazerCount: 5,
    forkCount: 1,
    primaryLanguage: { name: "Rust", color: "#dea584" },
    isPrivate: false,
    isArchived: false,
    isFork: false,
    pushedAt: "2026-01-01T00:00:00Z",
    licenseInfo: { spdxId: "MIT", name: "MIT License" },
    defaultBranchRef: { name: "main" },
    ...extra,
  });

  test("pinned repositories come from GraphQL with the server token, never a private one", async () => {
    vi.stubEnv("GITHUB_API_TOKEN", "server-token");
    const calls: { url: string; auth: string | null; body: string | null }[] = [];
    vi.stubGlobal("fetch", async (input: string | URL, init?: RequestInit) => {
      const headers = (init?.headers ?? {}) as Record<string, string>;
      calls.push({ url: String(input), auth: headers.Authorization ?? null, body: (init?.body as string) ?? null });
      return Response.json({
        data: {
          repositoryOwner: { pinnedItems: { nodes: [graphRepo("a"), graphRepo("hidden", { isPrivate: true }), null] } },
        },
      });
    });
    const { getShowcase } = await import("@/lib/github");
    const showcase = await getShowcase({ login: "ana", kind: "User" });
    expect(showcase.title).toBe("Pinned");
    expect(showcase.repos.map((r) => [r.name, r.languageColor, r.license])).toEqual([["a", "#dea584", "MIT"]]);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toMatch(/\/graphql$/);
    expect(calls[0]!.auth).toBe("Bearer server-token");
    expect(JSON.parse(calls[0]!.body!).variables).toEqual({ login: "ana" });
  });

  test("without a server token, the most-starred public repositories", async () => {
    const urls: string[] = [];
    vi.stubGlobal("fetch", async (input: string | URL) => {
      urls.push(String(input));
      return Response.json({
        items: [
          { ...rawRepo("big"), stargazers_count: 900 },
          { ...rawRepo("secret"), private: true },
        ],
      });
    });
    const { getShowcase } = await import("@/lib/github");
    const showcase = await getShowcase({ login: "tokio-rs", kind: "Organization" });
    expect(showcase).toMatchObject({ title: "Popular repositories", repos: [{ name: "big", languageColor: null }] });
    expect(urls.some((u) => u.includes("graphql"))).toBe(false);
    expect(decodeURIComponent(urls[0]!)).toContain("q=org:tokio-rs&sort=stars&order=desc&per_page=6");
  });

  test("a profile README only from a public repository", async () => {
    const answer = (priv: boolean, content: string | null) =>
      vi.stubGlobal("fetch", async (input: string | URL) => {
        const url = String(input);
        if (url.endsWith("/repos/tokio-rs/.github")) {
          return Response.json({ ...rawRepo(".github"), private: priv, default_branch: "trunk" });
        }
        if (url.includes("/contents/profile/README.md?ref=trunk") && content !== null) {
          return Response.json({
            type: "file",
            path: "profile/README.md",
            size: content.length,
            encoding: "base64",
            content: Buffer.from(content).toString("base64"),
          });
        }
        return new Response("", { status: 404 });
      });
    const { getProfileReadme } = await import("@/lib/github");
    const org = { login: "tokio-rs", kind: "Organization" as const };
    answer(false, "# Hello");
    expect(await getProfileReadme(org)).toEqual({
      repo: ".github",
      path: "profile/README.md",
      ref: "trunk",
      dir: "profile",
      text: "# Hello",
    });
    answer(true, "# Secret");
    expect(await getProfileReadme(org)).toBeNull();
    answer(false, null);
    expect(await getProfileReadme(org)).toBeNull();
  });
});

function rawRepo(name: string) {
  return {
    name,
    full_name: `tokio-rs/${name}`,
    owner: { login: "tokio-rs", avatar_url: "t.png" },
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
  };
}

describe("Sponsors link (F55, 8.7)", () => {
  test("asks GraphQL with the server token, and says no without one or on an error", async () => {
    vi.stubEnv("GITHUB_API_TOKEN", "server-token");
    const calls: { auth: string | null; body: string }[] = [];
    let answer: unknown = { data: { repositoryOwner: { hasSponsorsListing: true } } };
    vi.stubGlobal("fetch", async (_input: string | URL, init?: RequestInit) => {
      const headers = (init?.headers ?? {}) as Record<string, string>;
      calls.push({ auth: headers.Authorization ?? null, body: init?.body as string });
      return answer === null ? new Response("", { status: 502 }) : Response.json(answer);
    });
    const { hasSponsors } = await import("@/lib/github");
    expect(await hasSponsors("ana")).toBe(true);
    expect(calls[0]!.auth).toBe("Bearer server-token");
    expect(JSON.parse(calls[0]!.body).query).toContain("hasSponsorsListing");
    answer = { data: { repositoryOwner: {} } };
    expect(await hasSponsors("lantern-labs")).toBe(false);
    answer = null;
    expect(await hasSponsors("ana")).toBe(false);
    expect(await hasSponsors("../etc")).toBe(false);

    vi.unstubAllEnvs();
    calls.length = 0;
    expect(await hasSponsors("ana")).toBe(false);
    expect(calls).toHaveLength(0);
    expect(sponsorsUrl("ana")).toBe("https://github.com/sponsors/ana");
  });
});

describe("Contributions (6.3)", () => {
  /** Every date from `from` for `n` days, with `count(i)` contributions. */
  async function days(from: string, n: number, count: (i: number) => number = () => 0) {
    const { contributionStep } = await import("@/lib/owners");
    const start = Date.parse(`${from}T00:00:00Z`);
    return Array.from({ length: n }, (_, i) => {
      const c = count(i);
      return {
        date: new Date(start + i * 86_400_000).toISOString().slice(0, 10),
        count: c,
        step: contributionStep(c, null, 10),
      };
    });
  }

  test("a year that starts mid-week pads the first column, Sunday on top", async () => {
    const { layoutCalendar } = await import("@/lib/owners");
    // 2025-12-17 is a Wednesday.
    const layout = layoutCalendar(await days("2025-12-17", 365));
    expect(layout.weeks[0]!.slice(0, 3)).toEqual([null, null, null]);
    expect(layout.weeks[0]![3]!.date).toBe("2025-12-17");
    expect(layout.weeks[1]![0]!.date).toBe("2025-12-21"); // a Sunday
    expect(layout.weeks.every((w) => w.length === 7)).toBe(true);
    expect(layout.weeks.flat().filter(Boolean)).toHaveLength(365);
    expect(layout.weeks).toHaveLength(53);
  });

  test("a leap year has 366 days in 53 columns", async () => {
    const { layoutCalendar } = await import("@/lib/owners");
    // 2024-01-01 is a Monday; Dec 31 a Tuesday.
    const layout = layoutCalendar(await days("2024-01-01", 366));
    expect(layout.weeks).toHaveLength(53);
    expect(layout.weeks[0]![0]).toBeNull();
    expect(layout.weeks.flat().find((d) => d?.date === "2024-02-29")).toBeTruthy();
    expect(layout.weeks.at(-1)!.slice(3)).toEqual([null, null, null, null]);
  });

  test("months are labelled where their first Sunday's column starts, and never crowd", async () => {
    const { layoutCalendar } = await import("@/lib/owners");
    const year = layoutCalendar(await days("2024-01-01", 366));
    expect(year.months.map((m) => m.label)).toEqual([
      "Jan",
      "Feb",
      "Mar",
      "Apr",
      "May",
      "Jun",
      "Jul",
      "Aug",
      "Sep",
      "Oct",
      "Nov",
      "Dec",
    ]);
    // March 2024 starts on a Friday; its first Sunday is March 3.
    const march = year.months.find((m) => m.label === "Mar")!;
    expect(year.weeks[march.week]![0]!.date).toBe("2024-03-03");
    // A range starting late in a month drops that month's label (it would touch the next one).
    const late = layoutCalendar(await days("2025-12-24", 60));
    expect(late.months[0]!.label).toBe("Jan");
    for (let i = 1; i < year.months.length; i++) {
      expect(year.months[i]!.week - year.months[i - 1]!.week).toBeGreaterThanOrEqual(3);
    }
  });

  test("colour steps: GitHub's quartile, else a quarter of the busiest day; none is always 0", async () => {
    const { contributionStep } = await import("@/lib/owners");
    expect(contributionStep(0, "FOURTH_QUARTILE", 10)).toBe(0);
    expect(contributionStep(3, "SECOND_QUARTILE", 10)).toBe(2);
    expect(contributionStep(1, "NONE", 10)).toBe(1);
    expect(contributionStep(1, null, 40)).toBe(1);
    expect(contributionStep(20, null, 40)).toBe(2);
    expect(contributionStep(40, null, 40)).toBe(4);
    expect(contributionStep(5, "SOMETHING_NEW", 0)).toBe(1);
  });

  test("labels and the screen-reader summary", async () => {
    const { busiestMonth, dayLabel, yearRange } = await import("@/lib/owners");
    expect(dayLabel({ date: "2026-03-03", count: 4, step: 2 })).toBe("4 contributions on Mar 3");
    expect(dayLabel({ date: "2026-03-03", count: 1, step: 1 })).toBe("1 contribution on Mar 3");
    expect(dayLabel({ date: "2026-03-03", count: 0, step: 0 })).toBe("No contributions on Mar 3");
    expect(busiestMonth(await days("2026-01-30", 5, (i) => (i < 2 ? 5 : 1)))).toBe("January 2026");
    expect(busiestMonth(await days("2026-01-30", 5))).toBeNull();
    const now = new Date("2026-12-14T10:00:00Z");
    expect(yearRange(null, now)).toBeNull();
    expect(yearRange(2019, now)).toEqual({ from: "2019-01-01T00:00:00Z", to: "2019-12-31T23:59:59Z" });
    expect(yearRange(2026, now)).toEqual({ from: "2026-01-01T00:00:00Z", to: "2026-12-14T10:00:00.000Z" });
  });

  test("the calendar comes from GraphQL with the server token; private repositories are dropped", async () => {
    const { getContributions } = await import("@/lib/github");
    const fetch = vi.fn(async () =>
      Response.json({
        data: {
          user: {
            contributionsCollection: {
              contributionYears: [2026, 2025],
              contributionCalendar: {
                totalContributions: 7,
                weeks: [
                  {
                    contributionDays: [
                      { date: "2026-12-13", contributionCount: 0, contributionLevel: "NONE" },
                      { date: "2026-12-14", contributionCount: 7, contributionLevel: "FOURTH_QUARTILE" },
                    ],
                  },
                ],
              },
              commitContributionsByRepository: [
                {
                  repository: {
                    name: "pub",
                    owner: { login: "ana" },
                    isPrivate: false,
                    description: null,
                    primaryLanguage: null,
                  },
                  contributions: { totalCount: 5 },
                },
                {
                  repository: {
                    name: "work",
                    owner: { login: "acme" },
                    isPrivate: true,
                    description: "x",
                    primaryLanguage: null,
                  },
                  contributions: { totalCount: 2 },
                },
              ],
            },
          },
        },
      }),
    );
    vi.stubGlobal("fetch", fetch);
    // No server token: GraphQL isn't asked at all.
    expect(await getContributions("ana", null)).toBeNull();
    expect(fetch).not.toHaveBeenCalled();

    vi.stubEnv("GITHUB_API_TOKEN", "server-token");
    const c = await getContributions("ana", 2025);
    expect(c).toMatchObject({ total: 7, years: [2026, 2025], topRepos: [{ owner: "ana", name: "pub", commits: 5 }] });
    expect(c!.days.map((d) => d.step)).toEqual([0, 4]);
    const [, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer server-token");
    expect(JSON.parse(String(init.body)).variables).toEqual({
      login: "ana",
      from: "2025-01-01T00:00:00Z",
      to: "2025-12-31T23:59:59Z",
    });
  });
});
