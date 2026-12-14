import { isFullSha, parseGitHubBlobUrl, parseLineHash, parseReaderPath, type LineRange } from "./source";

/*
 * Tours (F38): a collection read one step at a time in the reader. Shared by
 * Next.js and Convex, so nothing here touches a runtime.
 */

/** A tour step's note is longer than an ordinary collection note: it is the tour's prose. */
export const MAX_TOUR_NOTE = 2_000;
/** Staff picks shown on Explore. */
export const MAX_STAFF_PICKS = 12;
/** Tours listed on a repository's page. */
export const MAX_REPO_TOURS = 20;

/** A file step as pasted: a ref that may still be a branch, and an optional range. */
export type StepLink = { owner: string; repo: string; ref: string; path: string; range: LineRange | null };

/**
 * Reads a file step from a GitHub file link
 * (`https://github.com/o/r/blob/main/src/a.ts#L10-L20`) or an OpenHub reader
 * link, absolute or from the address bar (`/repos/o/r/blob/<sha>/src/a.ts#L10`).
 * Anything else is null.
 */
export function parseStepLink(input: string): StepLink | null {
  const text = input.trim();
  if (!text) return null;
  const github = parseGitHubBlobUrl(text);
  if (github) return github;
  let url: URL;
  try {
    url = new URL(text, "https://openhub.invalid");
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const loc = parseReaderPath(url.pathname);
  if (!loc || loc.mode !== "blob" || !loc.ref) return null;
  return {
    owner: loc.owner,
    repo: loc.repo,
    ref: loc.ref,
    path: loc.path,
    range: url.hash ? parseLineHash(url.hash) : null,
  };
}

/** `/u/<login>/c/<slug>/tour/<n>`, with `n` counted from 1. */
export function tourStepUrl(login: string, slug: string, n: number): string {
  return `/u/${encodeURIComponent(login)}/c/${encodeURIComponent(slug)}/tour/${n}`;
}

/** The step number from a URL segment, or null when it isn't a whole number from 1. */
export function parseStepNumber(value: string): number | null {
  return /^[1-9]\d{0,3}$/.test(value) ? Number(value) : null;
}

/** Whether a ref is pinned already, so no branch has to be resolved. */
export function isPinned(ref: string): boolean {
  return isFullSha(ref);
}
