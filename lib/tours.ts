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

/** A step's title in the outline is at most this long. */
export const STEP_TITLE_MAX = 80;

/**
 * A step's title for the outline: the first sentence of its note, without
 * markdown emphasis or code marks, capped at `STEP_TITLE_MAX` characters
 * with an ellipsis. Null without a note.
 */
export function stepTitle(note: string | null): string | null {
  if (!note) return null;
  const paragraph = note.trim().split(/\n\s*\n|\n(?=\s*(?:[-*+>#]|\d+\.)\s)/)[0] ?? "";
  // Code spans keep their text; only their backticks go. Elsewhere emphasis marks go,
  // but not the underscores inside names like lua_State.
  const plain = paragraph
    .split(/(`+[^`]*`+)/)
    .map((part, i) =>
      i % 2 === 1
        ? part.replace(/`/g, "")
        : part
            .replace(/\*+/g, "")
            .replace(/(^|[^\p{L}\p{N}])_+(?=\S)/gu, "$1")
            .replace(/(\S)_+(?=[^\p{L}\p{N}_]|$)/gu, "$1")
            .replace(/`/g, "")
            .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1"),
    )
    .join("")
    .replace(/^\s*(#+|>|[-+]|\d+\.)\s+/, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!plain) return null;
  // The first sentence: up to a full stop, question or exclamation mark followed by a space.
  const end = plain.search(/[.!?](\s|$)/);
  const sentence = end >= 0 ? plain.slice(0, end + 1) : plain;
  if (sentence.length <= STEP_TITLE_MAX) return sentence;
  const cut = sentence.slice(0, STEP_TITLE_MAX - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > STEP_TITLE_MAX / 2 ? cut.slice(0, space) : cut).replace(/[\s,;:.]+$/, "")}…`;
}

/** Where a reader has been in a tour: the steps opened, and the last one. */
export type TourProgress = { last: number | null; visited: Set<number> };

/** The localStorage key of a tour's progress on this device. */
export function tourProgressKey(tourId: string): string {
  return `openhub:tour:${tourId}`;
}

/** Stores progress compactly: `<last>|<ranges>`, e.g. `5|1-3,5`. */
export function encodeTourProgress(p: TourProgress): string {
  const steps = [...p.visited].filter((n) => Number.isInteger(n) && n >= 1).sort((a, b) => a - b);
  const runs: string[] = [];
  for (let i = 0; i < steps.length; i++) {
    const start = steps[i]!;
    while (i + 1 < steps.length && steps[i + 1]! <= steps[i]! + 1) i++;
    runs.push(start === steps[i] ? String(start) : `${start}-${steps[i]}`);
  }
  return `${p.last ?? ""}|${[...new Set(runs)].join(",")}`;
}

/**
 * Reads stored progress, keeping only steps from 1 to `count` (a tour can
 * lose steps). Anything unreadable is no progress.
 */
export function decodeTourProgress(raw: string | null, count: number): TourProgress {
  const none: TourProgress = { last: null, visited: new Set() };
  if (!raw || raw.length > 4000) return none;
  const [lastPart, runs = ""] = raw.split("|");
  const visited = new Set<number>();
  for (const run of runs.split(",")) {
    const m = /^(\d{1,4})(?:-(\d{1,4}))?$/.exec(run);
    if (!m) continue;
    const a = Number(m[1]);
    const b = Math.min(Number(m[2] ?? m[1]), count);
    for (let n = Math.max(a, 1); n <= b; n++) visited.add(n);
  }
  const last = /^\d{1,4}$/.test(lastPart ?? "") ? Number(lastPart) : null;
  return { last: last !== null && last >= 1 && last <= count ? last : null, visited };
}

/** How a step's segment in the progress strip looks, seen from step `current`. */
export type SegmentState = "done" | "current" | "visited" | "ahead";

export function segmentState(k: number, current: number, visited: ReadonlySet<number>): SegmentState {
  if (k === current) return "current";
  if (!visited.has(k)) return "ahead";
  return k < current ? "done" : "visited";
}

/** Above this many steps the strip becomes a plain progress bar. */
export const MAX_STRIP_SEGMENTS = 40;

/** A file step's label: `path:start–end`, `path:7` for one line, or the path for a whole file. */
export function stepLabel(step: { path: string; startLine: number | null; endLine: number | null }): string {
  if (step.startLine === null || step.endLine === null) return step.path;
  return `${step.path}:${step.startLine === step.endLine ? step.startLine : `${step.startLine}–${step.endLine}`}`;
}

/** A swipe counts when it moves this far sideways, and clearly more sideways than up or down. */
const SWIPE_MIN = 60;
const SWIPE_RATIO = 1.5;

/** Whether a touch's movement is a sideways swipe: -1 to the left (Next), 1 to the right (Back), 0 otherwise. */
export function swipeDirection(dx: number, dy: number): -1 | 0 | 1 {
  if (Math.abs(dx) <= SWIPE_MIN || Math.abs(dx) <= SWIPE_RATIO * Math.abs(dy)) return 0;
  return dx < 0 ? -1 : 1;
}
