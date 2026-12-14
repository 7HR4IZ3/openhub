/**
 * Releases of followed repositories (F55, 8.5). Pure, shared by the Convex
 * job that reads them and the feed that shows them.
 */
import { compareUrl, readerTreeUrl } from "./source";

/** How long a release stays at the top of the Following feed. */
export const RELEASE_DAYS = 7;
/** Releases shown at once. */
export const MAX_RELEASES_SHOWN = 3;
const MAX_NAME = 100;
const DAY = 24 * 60 * 60 * 1000;

export type Release = {
  tag: string;
  /** The release's title on GitHub, when it differs from the tag. */
  name: string | null;
  url: string;
  publishedAt: number;
  /** The release before it, for "what changed". */
  previousTag: string | null;
};

type RawRelease = {
  tag_name?: unknown;
  name?: unknown;
  html_url?: unknown;
  published_at?: unknown;
  draft?: unknown;
  prerelease?: unknown;
};

/**
 * The newest published, non-draft, non-prerelease release in a page of
 * `GET /repos/{o}/{r}/releases`, with the one before it. Null when there is
 * none or the answer isn't a list.
 */
export function latestRelease(owner: string, repo: string, list: unknown): Release | null {
  if (!Array.isArray(list)) return null;
  const stable = (list as RawRelease[])
    .filter((r) => r && r.draft !== true && r.prerelease !== true && typeof r.tag_name === "string" && r.tag_name)
    .map((r) => ({ raw: r, at: typeof r.published_at === "string" ? Date.parse(r.published_at) : NaN }))
    .filter((r) => Number.isFinite(r.at))
    .sort((a, b) => b.at - a.at);
  const first = stable[0];
  if (!first) return null;
  const tag = first.raw.tag_name as string;
  const rawName = typeof first.raw.name === "string" ? first.raw.name.replace(/\s+/g, " ").trim() : "";
  const name = rawName && rawName !== tag ? rawName.slice(0, MAX_NAME) : null;
  const url =
    typeof first.raw.html_url === "string" && first.raw.html_url.startsWith("https://github.com/")
      ? first.raw.html_url
      : `https://github.com/${owner}/${repo}/releases/tag/${encodeURIComponent(tag)}`;
  return { tag, name, url, publishedAt: first.at, previousTag: (stable[1]?.raw.tag_name as string) ?? null };
}

/** Whether a release is recent enough for the feed. */
export function isRecentRelease(publishedAt: number, now: number): boolean {
  return publishedAt <= now + DAY && now - publishedAt <= RELEASE_DAYS * DAY;
}

/** "Discuss": the reader's comparison with the release before, or the tag's files for a first release. */
export function releaseDiscussHref(owner: string, repo: string, tag: string, previousTag: string | null): string {
  return previousTag ? compareUrl(owner, repo, previousTag, tag) : readerTreeUrl(owner, repo, tag);
}
