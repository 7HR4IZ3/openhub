import { afterEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "@/convex/_generated/api";
import { isRecentRelease, latestRelease, releaseDiscussHref } from "@/lib/releases";
import { repoKey } from "@/lib/source";
import { asUser, makeUser, setup, type T } from "./helpers";

const DAY = 24 * 60 * 60 * 1000;

afterEach(() => {
  vi.unstubAllGlobals();
});

const raw = (tag: string, at: string, over: Record<string, unknown> = {}) => ({
  tag_name: tag,
  name: tag,
  html_url: `https://github.com/ana/tempo/releases/tag/${tag}`,
  published_at: at,
  draft: false,
  prerelease: false,
  ...over,
});

describe("reading releases", () => {
  it("takes the newest stable release and the one before it", () => {
    const r = latestRelease("ana", "tempo", [
      raw("v3.0.0-rc.1", "2026-12-12T00:00:00Z", { prerelease: true }),
      raw("v2.1.0", "2026-12-10T00:00:00Z", { name: "  Faster   ticks " }),
      raw("draft", "2026-12-11T00:00:00Z", { draft: true }),
      raw("v2.0.0", "2026-11-01T00:00:00Z"),
    ]);
    expect(r).toEqual({
      tag: "v2.1.0",
      name: "Faster ticks",
      url: "https://github.com/ana/tempo/releases/tag/v2.1.0",
      publishedAt: Date.parse("2026-12-10T00:00:00Z"),
      previousTag: "v2.0.0",
    });
    // A name equal to the tag says nothing more; a strange link is rebuilt.
    const first = latestRelease("ana", "tempo", [raw("v1", "2026-01-01T00:00:00Z", { html_url: "javascript:x" })]);
    expect(first).toMatchObject({ name: null, url: "https://github.com/ana/tempo/releases/tag/v1", previousTag: null });
    expect(latestRelease("ana", "tempo", { message: "Not Found" })).toBeNull();
    expect(latestRelease("ana", "tempo", [])).toBeNull();
  });

  it("keeps a week of releases, and links to what changed", () => {
    const now = Date.parse("2026-12-14T00:00:00Z");
    expect(isRecentRelease(now - 6 * DAY, now)).toBe(true);
    expect(isRecentRelease(now - 8 * DAY, now)).toBe(false);
    expect(releaseDiscussHref("ana", "tempo", "v2.1.0", "v2.0.0")).toBe("/repos/ana/tempo/compare/v2.0.0...v2.1.0");
    expect(releaseDiscussHref("ana", "tempo", "v1", null)).toBe("/repos/ana/tempo/tree/v1");
  });
});

async function follow(t: T, userId: Awaited<ReturnType<typeof makeUser>>, owner: string, repo: string) {
  await t.mutation(internal.repos.insertFollow, { userId, repoKey: repoKey(owner, repo), owner, repo });
}

describe("the daily job and the feed", () => {
  it("reads followed repositories and shows the past week's releases to their followers", async () => {
    const t = setup();
    const ana = await makeUser(t, { login: "ana" });
    const kenji = await makeUser(t, { login: "kenji" });
    await follow(t, ana, "ana", "tempo");
    await follow(t, ana, "lantern-labs", "wick");
    await follow(t, ana, "theo", "gone");
    const now = new Date().toISOString();
    const urls: string[] = [];
    vi.stubGlobal("fetch", async (input: string | URL) => {
      const url = String(input);
      urls.push(url);
      if (url.includes("/ana/tempo/"))
        return Response.json([raw("v2.1.0", now), raw("v2.0.0", "2026-01-01T00:00:00Z")]);
      if (url.includes("/lantern-labs/wick/")) return Response.json([raw("v0.1.0", "2020-01-01T00:00:00Z")]);
      return new Response("", { status: 404 });
    });
    expect(await t.action(internal.releases.run, {})).toEqual({ checked: 3, found: 2 });
    expect(urls.every((u) => u.endsWith("/releases?per_page=10"))).toBe(true);

    const shown = await asUser(t, ana).query(api.releases.forFollowing, {});
    expect(shown.map((r) => [r.owner, r.repo, r.tag, r.previousTag])).toEqual([["ana", "tempo", "v2.1.0", "v2.0.0"]]);
    expect(await asUser(t, kenji).query(api.releases.forFollowing, {})).toEqual([]);
    expect(await t.query(api.releases.forFollowing, {})).toEqual([]);

    // Muting the repository hides its release.
    await asUser(t, ana).mutation(api.privacy.muteRepo, { owner: "ana", repo: "tempo", muted: true });
    expect(await asUser(t, ana).query(api.releases.forFollowing, {})).toEqual([]);
  });

  it("checks the longest-unchecked repositories first, within the day's calls", async () => {
    const t = setup();
    const ana = await makeUser(t, { login: "ana" });
    await follow(t, ana, "ana", "one");
    await follow(t, ana, "ana", "two");
    const urls: string[] = [];
    vi.stubGlobal("fetch", async (input: string | URL) => {
      urls.push(String(input));
      return Response.json([]);
    });
    await t.action(internal.releases.run, { maxCalls: 1 });
    await t.action(internal.releases.run, { maxCalls: 1 });
    expect(new Set(urls.map((u) => u.split("/")[5])).size).toBe(2);
  });
});
