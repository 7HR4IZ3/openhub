import { afterEach, describe, expect, test, vi } from "vitest";
import { activityDayLabel, activityItem, groupActivity, type RawOwnerEvent } from "@/lib/owners";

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

const A = "a".repeat(40);
const B = "b".repeat(40);
const C = "c".repeat(40);
const D = "d".repeat(40);
const ZERO = "0".repeat(40);

let n = 0;
function ev(type: string, payload: unknown, at = "2026-12-14T10:00:00Z", repo = "ana/kit", extra = {}): RawOwnerEvent {
  n += 1;
  return { id: String(n), type, created_at: at, repo: { name: repo }, payload, ...extra };
}

describe("activity items", () => {
  test("a push opens its change in the compare view, with GitHub's commits when it sends them", () => {
    const item = activityItem(
      ev("PushEvent", {
        ref: "refs/heads/main",
        before: A,
        head: B,
        size: 2,
        commits: [{ message: "first" }, { message: "Fix the parser\n\nLonger body" }],
      }),
    );
    expect(item).toMatchObject({
      kind: "push",
      branch: "main",
      commits: 2,
      message: "Fix the parser",
      href: `/repos/ana/kit/compare/${A}...${B}`,
    });
  });

  test("a push without commits (GitHub's trimmed payload) still links, and a new branch opens its tree", () => {
    expect(activityItem(ev("PushEvent", { ref: "refs/heads/dev", before: A, head: B }))).toMatchObject({
      commits: null,
      message: null,
      href: `/repos/ana/kit/compare/${A}...${B}`,
    });
    expect(activityItem(ev("PushEvent", { ref: "refs/heads/dev", before: ZERO, head: B }))?.href).toBe(
      `/repos/ana/kit/tree/${B}`,
    );
  });

  test("pull requests opened and merged compare their two ends, a fork's head included", () => {
    const pr = (action: string, extra: Record<string, unknown> = {}, head = "ana/kit") =>
      activityItem(
        ev("PullRequestEvent", {
          action,
          number: 7,
          pull_request: { title: "Add a cache", base: { sha: A }, head: { sha: B, repo: { name: head } }, ...extra },
        }),
      );
    expect(pr("opened")).toMatchObject({
      kind: "pr",
      action: "opened",
      number: 7,
      title: "Add a cache",
      href: `/repos/ana/kit/compare/${A}...${B}`,
    });
    expect(pr("closed", { merged: true })).toMatchObject({ action: "merged" });
    expect(pr("merged")).toMatchObject({ action: "merged" });
    expect(pr("closed", { merged: false })).toBeNull();
    expect(pr("reopened")).toBeNull();
    expect(pr("opened", {}, "bo/kit-fork")?.href).toBe(
      `/repos/ana/kit/compare/${encodeURIComponent(`${A}...bo:kit-fork:${B}`)}`,
    );
  });

  test("releases open at their tag; new repositories open the repository", () => {
    expect(
      activityItem(ev("ReleaseEvent", { action: "published", release: { tag_name: "v1.2", name: "Spring" } })),
    ).toMatchObject({ kind: "release", tag: "v1.2", name: "Spring", href: "/repos/ana/kit/tree/v1.2" });
    expect(activityItem(ev("ReleaseEvent", { action: "edited", release: { tag_name: "v1.2" } }))).toBeNull();
    expect(
      activityItem(ev("CreateEvent", { ref_type: "repository", description: "A kit" }, undefined, "ana/new")),
    ).toMatchObject({ kind: "repo", description: "A kit", href: "/repos/ana/new" });
    expect(activityItem(ev("CreateEvent", { ref_type: "branch", ref: "dev" }))).toBeNull();
  });

  test("private, unknown and malformed events are dropped", () => {
    const push = { ref: "refs/heads/main", before: A, head: B };
    expect(activityItem(ev("PushEvent", push, undefined, "ana/kit", { public: false }))).toBeNull();
    expect(activityItem(ev("WatchEvent", { action: "started" }))).toBeNull();
    expect(activityItem(ev("PushEvent", { ...push, head: "nope" }))).toBeNull();
    expect(activityItem(ev("PushEvent", { ...push, ref: "refs/tags/v1" }))).toBeNull();
    expect(activityItem(ev("PushEvent", push, undefined, "../etc"))).toBeNull();
    expect(activityItem(ev("PushEvent", null))).toBeNull();
  });
});

describe("grouping by day", () => {
  test("newest day first; a day's pushes to one branch become one item spanning them", () => {
    const days = groupActivity([
      ev("PushEvent", { ref: "refs/heads/main", before: A, head: B, size: 1 }, "2026-12-14T08:00:00Z"),
      ev("PushEvent", { ref: "refs/heads/main", before: B, head: C, size: 2 }, "2026-12-14T12:00:00Z"),
      ev("PushEvent", { ref: "refs/heads/dev", before: C, head: D }, "2026-12-14T09:00:00Z"),
      ev("ReleaseEvent", { action: "published", release: { tag_name: "v1" } }, "2026-12-12T10:00:00Z"),
      ev("WatchEvent", { action: "started" }, "2026-12-10T10:00:00Z"),
    ]);
    expect(days.map((d) => d.day)).toEqual(["2026-12-14", "2026-12-12"]);
    const [main, dev] = days[0]!.items;
    expect(main).toMatchObject({ branch: "main", pushes: 2, commits: 3, href: `/repos/ana/kit/compare/${A}...${C}` });
    expect(dev).toMatchObject({ branch: "dev", pushes: 1 });
  });

  test("a spanned push with an unknown count says so, and repeated events are shown once", () => {
    const first = ev("PushEvent", { ref: "refs/heads/main", before: A, head: B }, "2026-12-14T08:00:00Z");
    const days = groupActivity([
      first,
      first,
      ev("PushEvent", { ref: "refs/heads/main", before: B, head: C, size: 1 }, "2026-12-14T12:00:00Z"),
    ]);
    expect(days[0]!.items).toHaveLength(1);
    expect(days[0]!.items[0]).toMatchObject({ pushes: 2, commits: null });
  });

  test("day labels", () => {
    const now = new Date("2026-12-14T15:00:00Z");
    expect(activityDayLabel("2026-12-14", now)).toBe("Today");
    expect(activityDayLabel("2026-12-13", now)).toBe("Yesterday");
    expect(activityDayLabel("2026-12-10", now)).toBe("Thursday");
    expect(activityDayLabel("2026-11-02", now)).toBe("Nov 2");
    expect(activityDayLabel("2025-12-30", new Date("2026-01-20T00:00:00Z"))).toBe("Dec 30, 2025");
  });
});

describe("reading events from GitHub", () => {
  test("uses only the server's token, pages while pages are full, and drops private events", async () => {
    vi.stubEnv("GITHUB_API_TOKEN", "server-token");
    const calls: { url: string; auth: string | null }[] = [];
    const page = (count: number, start: number) =>
      Array.from({ length: count }, (_, i) => ({
        id: String(start + i),
        type: "PushEvent",
        public: i !== 0 ? true : start === 0 ? false : true,
        created_at: "2026-12-14T10:00:00Z",
        repo: { name: "ana/kit" },
        payload: {},
      }));
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        calls.push({ url: String(url), auth: new Headers(init?.headers).get("authorization") });
        const p = Number(new URL(String(url)).searchParams.get("page"));
        return new Response(JSON.stringify(p === 1 ? page(100, 0) : page(5, 100)), { status: 200 });
      }),
    );
    const { getOwnerEvents } = await import("@/lib/github");
    const events = await getOwnerEvents("ana");
    expect(calls.map((c) => new URL(c.url).pathname)).toEqual(["/users/ana/events/public", "/users/ana/events/public"]);
    expect(calls.every((c) => c.auth === "Bearer server-token")).toBe(true);
    expect(events).toHaveLength(104);
    expect(events.some((e) => e.public === false)).toBe(false);
  });

  test("refuses a login that isn't one before calling GitHub", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const { getOwnerEvents } = await import("@/lib/github");
    await expect(getOwnerEvents("../orgs/x")).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
  });
});
