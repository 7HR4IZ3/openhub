/**
 * "For you" ranking, version 1. Pure, so it is unit-tested and the same in
 * every runtime.
 *
 * A post's score is its engagement divided by its age:
 *
 *   (1 + reactions + 2·replies + 3·reposts + 2·quotes + bookmarks) / (ageHours + 2)^1.5
 *
 * then ×1.6 if you follow the author, ×1.4 if you follow its repository,
 * ×1.3 if you follow one of its topics or its language, and ×0.3 if you
 * already reacted to or saved it, so fresh things win.
 */

export type Signals = {
  reactions: number;
  replies: number;
  reposts: number;
  quotes: number;
  bookmarks: number;
  ageHours: number;
  followsAuthor: boolean;
  followsRepo: boolean;
  /** You follow one of its topics or its language. */
  followsTag?: boolean;
  engaged: boolean;
};

export const WINDOW_HOURS = 72;
export const BUCKET_MS = 10 * 60 * 1000;

/** A post's engagement, the top of `score` without the age: a repository's Top tab ranks by it. */
export function engagement(s: Pick<Signals, "reactions" | "replies" | "reposts" | "quotes" | "bookmarks">): number {
  return 1 + s.reactions + 2 * s.replies + 3 * s.reposts + 2 * s.quotes + s.bookmarks;
}

export function score(s: Signals): number {
  let value = engagement(s) / Math.pow(Math.max(0, s.ageHours) + 2, 1.5);
  if (s.followsAuthor) value *= 1.6;
  if (s.followsRepo) value *= 1.4;
  if (s.followsTag) value *= 1.3;
  if (s.engaged) value *= 0.3;
  return value;
}

/** The time a client should send: now, rounded down to 10 minutes, so results cache and stay stable while scrolling. */
export function bucketOf(now: number): number {
  return Math.floor(now / BUCKET_MS) * BUCKET_MS;
}

/*
 * Trending, recomputed for everyone every 30 minutes (`convex/trending.ts`).
 *
 * Posts: top-level posts from the last 24 hours, by `score` with no viewer
 * signals. Repositories: over 7 days, by the posts about them plus the
 * replies those posts have.
 */

export const TRENDING_POST_HOURS = 24;
export const TRENDING_REPO_DAYS = 7;
export const TRENDING_POSTS = 30;
export const TRENDING_REPOS = 15;

/** What the trending scan keeps of each post. */
export type TrendingCandidate<Id> = {
  id: Id;
  createdAt: number;
  reactions: number;
  replies: number;
  reposts: number;
  quotes: number;
  bookmarks: number;
  repo: { key: string; owner: string; repo: string } | null;
};

export function trendingPosts<Id>(items: TrendingCandidate<Id>[], now: number) {
  const since = now - TRENDING_POST_HOURS * 3_600_000;
  return items
    .filter((p) => p.createdAt >= since)
    .map((p) => ({
      id: p.id,
      createdAt: p.createdAt,
      score: score({
        ...p,
        ageHours: (now - p.createdAt) / 3_600_000,
        followsAuthor: false,
        followsRepo: false,
        engaged: false,
      }),
    }))
    .sort((a, b) => b.score - a.score || b.createdAt - a.createdAt)
    .slice(0, TRENDING_POSTS);
}

export function trendingRepos<Id>(items: TrendingCandidate<Id>[], now: number) {
  const since = now - TRENDING_REPO_DAYS * 24 * 3_600_000;
  const repos = new Map<
    string,
    { key: string; owner: string; repo: string; posts: number; score: number; last: number }
  >();
  for (const p of items) {
    if (!p.repo || p.createdAt < since) continue;
    const r = repos.get(p.repo.key) ?? { ...p.repo, posts: 0, score: 0, last: 0 };
    r.posts += 1;
    r.score += 1 + p.replies;
    r.last = Math.max(r.last, p.createdAt);
    repos.set(p.repo.key, r);
  }
  return [...repos.values()]
    .sort((a, b) => b.score - a.score || b.last - a.last)
    .slice(0, TRENDING_REPOS)
    .map((r) => ({ key: r.key, owner: r.owner, repo: r.repo, posts: r.posts, score: r.score }));
}
