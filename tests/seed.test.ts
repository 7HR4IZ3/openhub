import { createElement, type FC, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, test, vi } from "vitest";

// The live Convex hooks, answered per test.
const live = vi.hoisted(() => ({
  query: undefined as unknown,
  page: { results: [] as unknown[], status: "LoadingFirstPage", isLoading: true, loadMore: () => {} } as unknown,
  auth: { isLoading: true, isAuthenticated: false },
}));
vi.mock("convex/react", () => ({
  useQuery: (_q: unknown, args: unknown) => (args === "skip" ? undefined : live.query),
  usePaginatedQuery: () => live.page,
  useConvexAuth: () => live.auth,
  useAction: () => () => {},
}));

import { SeedProvider, useSeededPaginatedQuery, useSeededQuery } from "@/components/data/seed";
import { SessionProvider } from "@/components/data/session";
import { useViewer } from "@/components/shell/account";
import { api } from "@/convex/_generated/api";
import { seedKey, type Seeds } from "@/lib/seed-key";

const Seed = SeedProvider as FC<{ seeds: Seeds; children?: ReactNode }>;
const Session = SessionProvider as FC<{ viewer: unknown; children?: ReactNode }>;

function render(seeds: Seeds, View: FC) {
  return renderToStaticMarkup(createElement(Seed, { seeds }, createElement(View)));
}

beforeEach(() => {
  live.query = undefined;
  live.page = { results: [], status: "LoadingFirstPage", isLoading: true, loadMore: () => {} };
  live.auth = { isLoading: true, isAuthenticated: false };
});

describe("seedKey", () => {
  test("is the same whatever order the arguments were written in", () => {
    expect(seedKey(api.feeds.forYou, { bucket: 1, limit: 20 })).toBe(
      seedKey(api.feeds.forYou, { limit: 20, bucket: 1 }),
    );
    expect(seedKey(api.feeds.forYou, { bucket: 1, limit: 20 })).not.toBe(
      seedKey(api.feeds.forYou, { bucket: 2, limit: 20 }),
    );
    expect(seedKey(api.posts.byAuthor, { authorId: "u1" }, true)).toMatch(/#page$/);
  });
});

describe("useSeededQuery", () => {
  test("answers with the server's seed until the live result arrives", () => {
    const seeds = { [seedKey(api.users.profile, { login: "ana" })]: { name: "seeded" } };
    const View = () => JSON.stringify(useSeededQuery(api.users.profile, { login: "ana" }) ?? "loading");
    expect(render(seeds, View)).toContain("seeded");
    live.query = { name: "live" };
    expect(render(seeds, View)).toContain("live");
  });

  test("ignores seeds for other arguments and skipped queries", () => {
    const seeds = { [seedKey(api.users.profile, { login: "ana" })]: { name: "seeded" } };
    const Other = () => String(useSeededQuery(api.users.profile, { login: "bo" }));
    const Skipped = () => String(useSeededQuery(api.users.profile, "skip"));
    expect(render(seeds, Other)).toBe("undefined");
    expect(render(seeds, Skipped)).toBe("undefined");
  });
});

describe("useSeededPaginatedQuery", () => {
  const seeds = { [seedKey(api.posts.byAuthor, { authorId: "u1" }, true)]: { page: ["a", "b"], isDone: false } };
  const View = () => {
    const r = useSeededPaginatedQuery(api.posts.byAuthor, { authorId: "u1" as never }, { initialNumItems: 15 });
    return `${r.status}:${r.results.join(",")}`;
  };

  test("shows the seeded first page while the live one loads", () => {
    expect(render(seeds, View)).toBe("CanLoadMore:a,b");
    expect(render({}, View)).toBe("LoadingFirstPage:");
  });

  test("hands over to the live pages once they arrive", () => {
    live.page = { results: ["live"], status: "Exhausted", isLoading: false, loadMore: () => {} };
    expect(render(seeds, View)).toBe("Exhausted:live");
  });
});

describe("useViewer with the server's session", () => {
  const View = () => {
    const { loading, viewer } = useViewer();
    return loading ? "loading" : viewer ? `viewer:${(viewer as { login: string }).login}` : "signed out";
  };
  const withSession = (viewer: unknown) =>
    renderToStaticMarkup(createElement(Session, { viewer }, createElement(View)));

  test("renders final signed-out and signed-in states before the browser's check", () => {
    expect(renderToStaticMarkup(createElement(View))).toBe("loading");
    expect(withSession(null)).toBe("signed out");
    expect(withSession({ login: "ana" })).toBe("viewer:ana");
  });

  test("the browser's own answer wins once it is in", () => {
    live.auth = { isLoading: false, isAuthenticated: false };
    expect(withSession({ login: "ana" })).toBe("signed out");
    live.auth = { isLoading: false, isAuthenticated: true };
    live.query = { login: "bo" };
    expect(withSession(null)).toBe("viewer:bo");
  });
});
