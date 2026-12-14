/**
 * Pure helpers for bringing someone's GitHub network over (F55). Shared by
 * Convex and the browser, so they import nothing.
 */

/** GitHub's largest page. */
export const GITHUB_PAGE = 100;
/** Pages read of who someone follows, and of who follows them: at most 500 people each. */
export const NETWORK_PAGES = 5;
/** Members kept from the people someone follows on GitHub. */
export const MAX_KEPT = 200;
/** People followed at once from the card. */
export const MAX_FOLLOW_ALL = 50;
/** Pages read of someone's stars (8.2): at most 300 repositories. */
export const STAR_PAGES = 3;
/** Starred repositories with discussion offered on the card, and followed at once. */
export const MAX_STAR_REPOS = 10;
/** A scan can run again after this long. */
export const SCAN_EVERY = 24 * 60 * 60 * 1000;

/**
 * The GitHub account ids in one page of `/users/{login}/following` or
 * `/followers`, as strings (how `users.githubId` stores them), without
 * repeats. Anything that isn't a list of accounts gives none.
 */
export function githubAccountIds(page: unknown): string[] {
  if (!Array.isArray(page)) return [];
  const ids = new Set<string>();
  for (const item of page) {
    const id = (item as { id?: unknown } | null)?.id;
    if (typeof id === "number" && Number.isSafeInteger(id) && id > 0) ids.add(String(id));
  }
  return [...ids];
}

/** The URL of one page of someone's following or followers list. */
export function networkPageUrl(login: string, list: "following" | "followers", page: number): string {
  return `https://api.github.com/users/${encodeURIComponent(login)}/${list}?per_page=${GITHUB_PAGE}&page=${page}`;
}

/**
 * The public repositories in one page of `/users/{login}/starred`, as
 * `owner/repo` in GitHub's case, without repeats. Private ones (which a
 * person's own token could list) and anything malformed are left out.
 */
export function starredNames(page: unknown): string[] {
  if (!Array.isArray(page)) return [];
  const names = new Set<string>();
  for (const item of page) {
    const repo = item as { full_name?: unknown; private?: unknown } | null;
    if (repo?.private !== false || typeof repo.full_name !== "string") continue;
    if (/^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(repo.full_name)) names.add(repo.full_name);
  }
  return [...names];
}

export function starredPageUrl(login: string, page: number): string {
  return `https://api.github.com/users/${encodeURIComponent(login)}/starred?per_page=${GITHUB_PAGE}&page=${page}`;
}

/** Whether a scan may run again: never ran, or ran at least `SCAN_EVERY` ago. */
export function canScan(checkedAt: number | null, now: number): boolean {
  return checkedAt === null || now - checkedAt >= SCAN_EVERY;
}

/** The card's button: "Follow 3", or "Follow" when nobody is ticked. */
export function followAllLabel(count: number): string {
  return count === 0 ? "Follow" : `Follow ${count}`;
}
