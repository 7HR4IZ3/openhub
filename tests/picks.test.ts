import { afterEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "@/convex/_generated/api";
import { choosePicks, PICK_LANGUAGES, readableScore, type ReadableMeta } from "@/lib/source";
import { asUser, makeUser, setup } from "./helpers";

const NOW = Date.UTC(2026, 11, 13);
const base: ReadableMeta = {
  size: 300,
  stars: 1000,
  fork: false,
  archived: false,
  pushedAt: "2026-10-01T00:00:00Z",
  license: true,
  root: [
    { name: "README.md", dir: false },
    { name: "tests", dir: true },
    { name: "src", dir: true },
  ],
};

describe("readableScore", () => {
  it("leaves out forks, archived and big repositories", () => {
    expect(readableScore({ ...base, fork: true }, NOW)).toBeNull();
    expect(readableScore({ ...base, archived: true }, NOW)).toBeNull();
    expect(readableScore({ ...base, size: 5000 }, NOW)).toBeNull();
  });

  it("gives each reason", () => {
    expect(readableScore(base, NOW)!.reasons).toEqual(["small", "tests", "readme", "license", "active"]);
    const bare = readableScore(
      { ...base, size: 3000, license: false, pushedAt: "2024-01-01T00:00:00Z", root: [] },
      NOW,
    );
    expect(bare!.reasons).toEqual([]);
    // A LICENSE file counts when GitHub didn't detect one; `spec/` counts as tests.
    const files = readableScore(
      {
        ...base,
        license: false,
        root: [
          { name: "LICENSE", dir: false },
          { name: "spec", dir: true },
        ],
      },
      NOW,
    );
    expect(files!.reasons).toEqual(["small", "tests", "license", "active"]);
  });

  it("ranks smaller and tidier above bigger, with stars only breaking ties", () => {
    const small = readableScore(base, NOW)!.score;
    const medium = readableScore({ ...base, size: 1500 }, NOW)!.score;
    const noTests = readableScore({ ...base, root: [{ name: "README.md", dir: false }] }, NOW)!.score;
    const famous = readableScore({ ...base, size: 1500, stars: 200_000 }, NOW)!.score;
    expect(small).toBeGreaterThan(medium);
    expect(small).toBeGreaterThan(noTests);
    expect(small).toBeGreaterThan(famous);
    expect(famous).toBeGreaterThan(medium);
  });
});

describe("choosePicks", () => {
  it("takes the best, at most a few per language", () => {
    const picks = [
      ...Array.from({ length: 8 }, (_, i) => ({ id: `go${i}`, language: "go", score: 9 - i * 0.1, stars: 1 })),
      { id: "rs", language: "rust", score: 5, stars: 1 },
    ];
    const out = choosePicks(picks, 7, 6);
    expect(out.map((p) => p.id)).toEqual(["go0", "go1", "go2", "go3", "go4", "go5", "rs"]);
  });
});

type Repo = { name: string; owner: string; size: number; stars: number; private?: boolean; root: string[] };

/** GitHub with a search per language and root folders; `/` marks a folder. */
function stubSearch(byLanguage: Record<string, Repo[]>) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (input: string | URL) => {
    const url = String(input);
    calls.push(url);
    const search = url.match(/\/search\/repositories\?q=([^&]+)/);
    if (search) {
      const lang = /language:"?([^"\s]+)"?/.exec(decodeURIComponent(search[1]!))![1]!;
      const items = (byLanguage[lang] ?? []).map((r) => ({
        name: r.name,
        owner: { login: r.owner, avatar_url: null },
        private: !!r.private,
        fork: false,
        archived: false,
        size: r.size,
        stargazers_count: r.stars,
        description: `${r.name} description`,
        pushed_at: "2026-11-01T00:00:00Z",
        license: { spdx_id: "MIT" },
      }));
      return Response.json({ items });
    }
    const contents = url.match(/\/repos\/([^/]+)\/([^/]+)\/contents\/$/);
    if (contents) {
      const repo = Object.values(byLanguage)
        .flat()
        .find((r) => r.owner === contents[1] && r.name === contents[2]);
      if (!repo) return new Response("", { status: 404 });
      return Response.json(
        repo.root.map((n) => ({ name: n.replace(/\/$/, ""), type: n.endsWith("/") ? "dir" : "file" })),
      );
    }
    return new Response("", { status: 404 });
  });
  return calls;
}

describe("picks", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("refresh searches each language, scores, and stores the best", async () => {
    const t = setup();
    const calls = stubSearch({
      go: [
        { name: "tidy", owner: "ana", size: 200, stars: 500, root: ["README.md", "tests/"] },
        { name: "big", owner: "ana", size: 4000, stars: 9000, root: [] },
        { name: "secret", owner: "ana", size: 100, stars: 300, private: true, root: ["README.md"] },
      ],
      rust: [{ name: "small", owner: "bo", size: 900, stars: 300, root: ["README.md"] }],
    });
    await t.action(internal.picks.refresh, {});
    // One search per language and one root read per public result.
    expect(calls.filter((u) => u.includes("/search/")).length).toBe(PICK_LANGUAGES.length);
    expect(calls.filter((u) => u.endsWith("/contents/")).length).toBe(3);

    const picks = await t.query(api.picks.list, {});
    expect(picks.map((p) => p.repoKey)).toEqual(["github:ana/tidy", "github:bo/small", "github:ana/big"]);
    expect(picks[0]!.reasons).toEqual(["small", "tests", "readme", "license", "active"]);
    expect((await t.query(api.picks.list, { language: "rust" })).map((p) => p.repoKey)).toEqual(["github:bo/small"]);
  });

  it("keeps yesterday's picks when GitHub fails", async () => {
    const t = setup();
    stubSearch({ go: [{ name: "tidy", owner: "ana", size: 200, stars: 500, root: [] }] });
    await t.action(internal.picks.refresh, {});
    vi.stubGlobal("fetch", async () => new Response("", { status: 503 }));
    await t.action(internal.picks.refresh, {});
    expect((await t.query(api.picks.list, {})).map((p) => p.repoKey)).toEqual(["github:ana/tidy"]);
  });

  it("hidden picks stay hidden across refreshes, and only admins hide", async () => {
    const t = setup();
    const admin = await makeUser(t, { role: "admin" });
    const mod = await makeUser(t, { role: "moderator" });
    const repos = {
      go: [
        { name: "tidy", owner: "ana", size: 200, stars: 500, root: ["README.md"] },
        { name: "other", owner: "ana", size: 300, stars: 400, root: [] },
      ],
    };
    stubSearch(repos);
    await t.action(internal.picks.refresh, {});

    await expect(asUser(t, mod).mutation(api.picks.hide, { repoKey: "github:ana/tidy", hidden: true })).rejects.toThrow(
      "You don't have access to this.",
    );
    await asUser(t, admin).mutation(api.picks.hide, { repoKey: "github:ana/tidy", hidden: true });
    expect((await t.query(api.picks.list, {})).map((p) => p.repoKey)).toEqual(["github:ana/other"]);

    await t.action(internal.picks.refresh, {});
    expect((await t.query(api.picks.list, {})).map((p) => p.repoKey)).toEqual(["github:ana/other"]);
    expect(await asUser(t, mod).query(api.picks.hiddenPicks, {})).toEqual([]);
    expect((await asUser(t, admin).query(api.picks.hiddenPicks, {})).map((p) => p.repoKey)).toEqual([
      "github:ana/tidy",
    ]);

    await asUser(t, admin).mutation(api.picks.hide, { repoKey: "github:ana/tidy", hidden: false });
    expect((await t.query(api.picks.list, {})).map((p) => p.repoKey)).toEqual(["github:ana/tidy", "github:ana/other"]);
  });
});
