/**
 * "For you" ranking, version 1. Pure, so it is unit-tested and the same in
 * every runtime.
 *
 * A post's score is its engagement divided by its age:
 *
 *   (1 + reactions + 2·replies + 3·reposts + 2·quotes + bookmarks) / (ageHours + 2)^1.5
 *
 * then ×1.6 if you follow the author, ×1.4 if you follow its repository, and
 * ×0.3 if you already reacted to or saved it, so fresh things win.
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
  engaged: boolean;
};

export const WINDOW_HOURS = 72;
export const BUCKET_MS = 10 * 60 * 1000;

export function score(s: Signals): number {
  const engagement = 1 + s.reactions + 2 * s.replies + 3 * s.reposts + 2 * s.quotes + s.bookmarks;
  let value = engagement / Math.pow(Math.max(0, s.ageHours) + 2, 1.5);
  if (s.followsAuthor) value *= 1.6;
  if (s.followsRepo) value *= 1.4;
  if (s.engaged) value *= 0.3;
  return value;
}

/** The time a client should send: now, rounded down to 10 minutes, so results cache and stay stable while scrolling. */
export function bucketOf(now: number): number {
  return Math.floor(now / BUCKET_MS) * BUCKET_MS;
}
