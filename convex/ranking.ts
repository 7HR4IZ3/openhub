/**
 * "For you" ranking, version 1. Pure, so it is unit-tested and the same in
 * every runtime.
 *
 * A post's score is its engagement divided by its age:
 *
 *   (1 + reactions + 2·replies + 3·reposts + 2·quotes + bookmarks) / (ageHours + 2)^1.5
 *
 * then ×1.6 if you follow the author, ×1.4 if you follow its repository
 * (×1.2 if you only starred it on GitHub), ×1.3 if you follow one of its
 * topics or its language, and ×0.3 if you already reacted to or saved it,
 * so fresh things win.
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
  /** You starred its repository on GitHub (F55); counts only when you don't follow it here. */
  starredRepo?: boolean;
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
  else if (s.starredRepo) value *= 1.2;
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
  return activeRepos(items, now - TRENDING_REPO_DAYS * 24 * 3_600_000, TRENDING_REPOS);
}

/** Repositories by the posts about them since `since` plus those posts' replies, latest post breaking ties. */
export function activeRepos<Id>(items: TrendingCandidate<Id>[], since: number, limit: number) {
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
    .slice(0, limit)
    .map((r) => ({ key: r.key, owner: r.owner, repo: r.repo, posts: r.posts, score: r.score }));
}

/*
 * Topic and language pages (F36), recomputed for everyone every hour
 * (`tags.refreshRanks`). Over the last 30 days, for each tag:
 *
 * - Top posts: engagement / (ageDays + 2), so a strong post stays near the
 *   top for weeks but a fresh one can pass it.
 * - Active repositories: posts about them plus those posts' replies.
 * - People: whoever posted most, then the most engagement, then the latest.
 */

export const TAG_DAYS = 30;
export const TAG_TOP_POSTS = 20;
export const TAG_REPOS = 10;
export const TAG_PEOPLE = 10;
/** Only the busiest tags are ranked, so one refresh stays well inside a transaction's limits. */
export const TAG_MAX = 300;

/** A trending candidate with its author and tags. */
export type TagCandidate<Id, UserId> = TrendingCandidate<Id> & { authorId: UserId; tags: string[] };

export type TagRanks<Id, UserId> = {
  tag: string;
  posts: { id: Id; score: number }[];
  repos: { key: string; owner: string; repo: string; posts: number; score: number }[];
  people: { userId: UserId; posts: number; score: number }[];
};

export function tagScore(p: TrendingCandidate<unknown>, now: number): number {
  return engagement(p) / (Math.max(0, now - p.createdAt) / 86_400_000 + 2);
}

/** The ranked lists for the busiest `TAG_MAX` tags, busiest first. */
export function tagRanks<Id, UserId>(items: TagCandidate<Id, UserId>[], now: number): TagRanks<Id, UserId>[] {
  const since = now - TAG_DAYS * 86_400_000;
  const byTag = new Map<string, TagCandidate<Id, UserId>[]>();
  for (const p of items) {
    if (p.createdAt < since) continue;
    for (const tag of new Set(p.tags)) {
      const list = byTag.get(tag) ?? [];
      list.push(p);
      byTag.set(tag, list);
    }
  }
  const busiest = [...byTag.entries()]
    .sort((a, b) => b[1].length - a[1].length || (a[0] < b[0] ? -1 : 1))
    .slice(0, TAG_MAX);
  return busiest.map(([tag, list]) => {
    const posts = list
      .map((p) => ({ id: p.id, createdAt: p.createdAt, score: tagScore(p, now) }))
      .sort((a, b) => b.score - a.score || b.createdAt - a.createdAt)
      .slice(0, TAG_TOP_POSTS)
      .map(({ id, score }) => ({ id, score }));

    const repos = activeRepos(list, since, TAG_REPOS);

    const people = new Map<UserId, { userId: UserId; posts: number; score: number; last: number }>();
    for (const p of list) {
      const row = people.get(p.authorId) ?? { userId: p.authorId, posts: 0, score: 0, last: 0 };
      row.posts += 1;
      row.score += engagement(p);
      row.last = Math.max(row.last, p.createdAt);
      people.set(p.authorId, row);
    }
    const ranked = [...people.values()]
      .sort((a, b) => b.posts - a.posts || b.score - a.score || b.last - a.last)
      .slice(0, TAG_PEOPLE)
      .map(({ userId, posts, score }) => ({ userId, posts, score }));

    return { tag, posts, repos, people: ranked };
  });
}
