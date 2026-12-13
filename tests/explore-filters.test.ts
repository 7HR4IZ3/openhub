import { describe, expect, it } from "vitest";
import { api } from "@/convex/_generated/api";
import { parseRepoFilters, repoFilterParams, repoSearchQuery, type RepoFilters } from "@/lib/source";
import { makePost, makeUser, setup } from "./helpers";

const none: RepoFilters = { lang: null, stars: null, active: false, discussed: false, sort: "best" };
const NOW = Date.UTC(2026, 11, 13);

describe("repoSearchQuery", () => {
  it("leaves a plain query alone", () => {
    expect(repoSearchQuery("  parser  ", none, NOW)).toEqual({ q: "parser", sort: null });
  });

  it("adds qualifiers for each filter", () => {
    expect(repoSearchQuery("parser", { ...none, lang: "rust", stars: "1k", active: true, sort: "stars" }, NOW)).toEqual(
      {
        q: "parser language:rust stars:>=1000 pushed:>=2026-11-13",
        sort: "stars",
      },
    );
    expect(repoSearchQuery("", { ...none, lang: "c++", sort: "updated" }, NOW)).toEqual({
      q: 'language:"c++"',
      sort: "updated",
    });
  });

  it("drops typed qualifiers that a filter replaces, and keeps the rest", () => {
    expect(
      repoSearchQuery(
        "http language:go stars:>5 topic:cli pushed:>2020-01-01",
        { ...none, lang: "rust", stars: "100" },
        NOW,
      ).q,
    ).toBe("http topic:cli pushed:>2020-01-01 language:rust stars:>=100");
    expect(repoSearchQuery('language:"c#" app', { ...none, lang: "go" }, NOW).q).toBe("app language:go");
  });
});

describe("parseRepoFilters", () => {
  it("reads valid parameters and ignores the rest", () => {
    expect(parseRepoFilters({ lang: "Rust", stars: "10k", active: "1", discussed: "1", sort: "updated" })).toEqual({
      lang: "rust",
      stars: "10k",
      active: true,
      discussed: true,
      sort: "updated",
    });
    expect(parseRepoFilters({ lang: "<script>", stars: "5", active: "yes", sort: "random" })).toEqual(none);
  });

  it("round-trips through search parameters, leaving defaults out", () => {
    const f: RepoFilters = { lang: "go", stars: null, active: true, discussed: false, sort: "best" };
    expect(repoFilterParams(f)).toEqual({ lang: "go", active: "1" });
    expect(parseRepoFilters(repoFilterParams(f))).toEqual(f);
    expect(repoFilterParams(none)).toEqual({});
  });
});

describe("repos.discussed", () => {
  it("counts visible top-level posts per repository", async () => {
    const t = setup();
    const ana = await makeUser(t, { login: "ana" });
    const a = await makePost(t, ana, { repoKey: "a/x" });
    await makePost(t, ana, { repoKey: "a/x" });
    await makePost(t, ana, { repoKey: "a/x", heldAt: Date.now() });
    await makePost(t, ana, { repoKey: "a/x", replyToId: a, rootId: a, isReply: true });
    await makePost(t, ana, { repoKey: "b/y", removedAt: Date.now() });
    const out = await t.query(api.repos.discussed, { repoKeys: ["a/x", "b/y", "c/z", "a/x"] });
    expect(out).toEqual([{ repoKey: "a/x", posts: 2 }]);
  });
});
