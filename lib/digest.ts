/*
 * The weekly digest (F50): weeks are ISO weeks in UTC, Monday to Monday,
 * named like `2026-W50`. Pure, so the cron, the page and tests share it.
 */

const DAY = 24 * 60 * 60 * 1000;
const WEEK = 7 * DAY;

/** Followed repositories and topics a digest looks at, and posts shown for each. */
export const DIGEST_MAX_REPOS = 30;
export const DIGEST_MAX_TAGS = 30;
export const DIGEST_TOP = 3;
/** Posts read per repository or topic to pick its top ones. */
export const DIGEST_SCAN = 50;

/** Monday 00:00 UTC of the week holding `ms`. */
function mondayOf(ms: number): number {
  const day = Math.floor(ms / DAY);
  // 1970-01-01 was a Thursday: day 0 is weekday 3 counting from Monday.
  const weekday = (day + 3) % 7;
  return (day - weekday) * DAY;
}

/** The ISO week holding `ms`, as `YYYY-Www`. */
export function isoWeek(ms: number): string {
  const monday = mondayOf(ms);
  // The ISO year is the year of the week's Thursday.
  const thursday = new Date(monday + 3 * DAY);
  const year = thursday.getUTCFullYear();
  const firstThursday = mondayOf(Date.UTC(year, 0, 4)) + 3 * DAY;
  const week = Math.round((thursday.getTime() - firstThursday) / WEEK) + 1;
  return `${year}-W${String(week).padStart(2, "0")}`;
}

/** A week's start and end (exclusive), or null when `id` isn't a week. */
export function weekRange(id: string): { start: number; end: number } | null {
  const m = id.match(/^(\d{4})-W(\d{2})$/);
  if (!m) return null;
  const year = Number(m[1]);
  const week = Number(m[2]);
  if (week < 1 || week > 53) return null;
  const start = mondayOf(Date.UTC(year, 0, 4)) + (week - 1) * WEEK;
  if (isoWeek(start) !== id) return null;
  return { start, end: start + WEEK };
}

/** The week before the one holding `ms`: what Monday's digest is about. */
export function previousWeek(ms: number): string {
  return isoWeek(mondayOf(ms) - DAY);
}

/** "Dec 7 – 13", or across months "Nov 30 – Dec 6", for the digest's heading. */
export function weekLabel(range: { start: number; end: number }): string {
  const fmt = (ms: number, month: boolean) =>
    new Date(ms).toLocaleDateString("en-US", { timeZone: "UTC", day: "numeric", ...(month ? { month: "short" } : {}) });
  const first = new Date(range.start);
  const last = new Date(range.end - DAY);
  const sameMonth = first.getUTCMonth() === last.getUTCMonth();
  return `${fmt(range.start, true)} – ${fmt(range.end - DAY, !sameMonth)}`;
}

/** The day a watch alert is grouped by: one per repository per day. */
export function alertDay(ms: number): number {
  return Math.floor(ms / DAY);
}
