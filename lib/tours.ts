import { isFullSha, parseGitHubBlobUrl, parseLineHash, parseReaderPath, splitLines, type LineRange } from "./source";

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

/** Whether a path is a tour's step page (`/u/<login>/c/<slug>/tour/<n>`), where the note sheet owns the bottom of a phone's screen. */
export function isTourStepPath(path: string): boolean {
  return /^\/u\/[^/]+\/c\/[^/]+\/tour(\/|$)/.test(path);
}

/** The step number from a URL segment, or null when it isn't a whole number from 1. */
export function parseStepNumber(value: string): number | null {
  return /^[1-9]\d{0,3}$/.test(value) ? Number(value) : null;
}

/** Whether a ref is pinned already, so no branch has to be resolved. */
export function isPinned(ref: string): boolean {
  return isFullSha(ref);
}

/** Lines a step's range shows when unfolded on the tour's page; the reader has the rest. */
export const STEP_PREVIEW_RANGE_LINES = 200;
/** Lines a whole-file step shows when unfolded on the tour's page. */
export const STEP_PREVIEW_FILE_LINES = 60;

/** A step's lines as the tour's page shows them: real numbers, and how many more the reader has. */
export type StepExcerpt = { start: number; end: number; lineCount: number; code: string; more: number };

/**
 * The lines of a file step, from its file's text: the range (capped at
 * `STEP_PREVIEW_RANGE_LINES`), or the file's first `STEP_PREVIEW_FILE_LINES`
 * lines. Null when the range starts past the end of the file.
 */
export function stepExcerpt(text: string, range: LineRange | null): StepExcerpt | null {
  const lines = splitLines(text);
  const lineCount = lines.length;
  const start = range ? range.start : 1;
  if (start < 1 || start > lineCount) return null;
  const last = range ? Math.min(Math.max(range.end, start), lineCount) : lineCount;
  const cap = range ? STEP_PREVIEW_RANGE_LINES : STEP_PREVIEW_FILE_LINES;
  const end = Math.min(last, start + cap - 1);
  return { start, end, lineCount, code: lines.slice(start - 1, end).join("\n"), more: last - end };
}

/** Tours shown per page of the library (`/explore/tours`). */
export const TOUR_LIBRARY_PAGE = 20;

/** The library's areas, in the order its filter chips show them. */
export const TOUR_AREAS = [
  { slug: "languages", label: "Languages" },
  { slug: "databases", label: "Databases" },
  { slug: "systems", label: "Systems" },
  { slug: "networking", label: "Networking" },
  { slug: "web", label: "Web" },
  { slug: "graphics", label: "Graphics and games" },
  { slug: "tools", label: "Tools" },
  { slug: "ml", label: "Machine learning" },
  { slug: "security", label: "Security" },
  { slug: "algorithms", label: "Algorithms" },
] as const;

export type TourArea = (typeof TOUR_AREAS)[number]["slug"];

export function isTourArea(value: unknown): value is TourArea {
  return typeof value === "string" && TOUR_AREAS.some((a) => a.slug === value);
}

/** An area's label, or null when the slug isn't an area. */
export function tourAreaLabel(slug: string | null): string | null {
  return TOUR_AREAS.find((a) => a.slug === slug)?.label ?? null;
}
