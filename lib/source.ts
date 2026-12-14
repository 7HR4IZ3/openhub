/**
 * Pure helpers for source references. Shared by the Next.js app and Convex,
 * so this module must not import anything runtime-specific.
 */

export const MAX_SNIPPET_LINES = 120;
export const MAX_SNIPPET_CHARS = 12_000;
/** A post holds at most this many excerpts, and this many lines and characters of code in total. */
export const MAX_POST_SOURCES = 4;
export const MAX_POST_LINES = 200;
export const MAX_POST_CODE_CHARS = 24_000;

const SHA_RE = /^[0-9a-f]{40}$/i;
const NAME_RE = /^[A-Za-z0-9_.-]{1,100}$/;

export function isFullSha(value: string): boolean {
  return SHA_RE.test(value);
}

export function isValidRepoPart(value: string): boolean {
  return NAME_RE.test(value) && value !== "." && value !== "..";
}

/** A GitHub login: letters, digits and single hyphens, at most 39 characters. */
export function isGitHubLogin(value: string): boolean {
  return /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/.test(value);
}

/**
 * Where to send someone after signing in: a path on this site, or "/".
 * Refuses absolute and protocol-relative URLs, and backslashes and control
 * characters, which browsers read as "/" or drop (`/\evil.example` is
 * `//evil.example`).
 */
export function safeNextPath(next: string | null | undefined): string {
  if (!next || next.length > 2000 || !next.startsWith("/") || next.startsWith("//")) return "/";
  if (/[\\\u0000-\u001f\u007f]/.test(next)) return "/";
  return next;
}

/**
 * Whether a GitHub API URL's path (before any `?`) has a `.` or `..`
 * segment, raw or percent-encoded, or a backslash. The URL parser would
 * resolve them, so a crafted owner, repository or ref could reach another
 * endpoint with the server's token. GitHub calls refuse such URLs.
 */
export function hasDotSegment(url: string): boolean {
  const path = url.split(/[?#]/, 1)[0]!;
  return path.includes("\\") || /\/(?:\.|%2e){1,2}(?=\/|$)/i.test(path);
}

/** A path inside a repository: no leading slash, no `..` segments. */
export function isSafeRepoPath(path: string): boolean {
  if (path.length === 0 || path.length > 1000) return false;
  if (path.startsWith("/") || path.includes("\\")) return false;
  return path.split("/").every((seg) => seg.length > 0 && seg !== "." && seg !== "..");
}

export type LineRange = { start: number; end: number };

/** Parses `L10`, `L10-L20`, `L10-20` (with or without a leading `#`). */
export function parseLineHash(hash: string): LineRange | null {
  const m = /^#?L(\d+)(?:-L?(\d+))?$/.exec(hash.trim());
  if (!m) return null;
  const a = Number(m[1]);
  const b = m[2] ? Number(m[2]) : a;
  if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b) || a < 1 || b < 1) return null;
  return { start: Math.min(a, b), end: Math.max(a, b) };
}

export function formatLineHash(range: LineRange): string {
  return range.start === range.end ? `L${range.start}` : `L${range.start}-L${range.end}`;
}

/** The most separate ranges one excerpt can show (lines 4–7, 15–19, …). */
export const MAX_RANGES = 6;

/** Sorted, with overlapping or touching ranges merged into one. */
export function normalizeRanges(ranges: readonly LineRange[]): LineRange[] {
  const sorted = [...ranges].sort((a, b) => a.start - b.start || a.end - b.end);
  const out: LineRange[] = [];
  for (const r of sorted) {
    const last = out[out.length - 1];
    if (last && r.start <= last.end + 1) last.end = Math.max(last.end, r.end);
    else out.push({ start: r.start, end: r.end });
  }
  return out;
}

/** `#L4-L7,L15-L19`: several ranges in the reader's address. Null unless every part reads. */
export function parseLineHashes(hash: string): LineRange[] | null {
  const parts = hash.trim().replace(/^#/, "").split(",");
  const ranges = parts.map((p) => parseLineHash(p));
  if (ranges.length === 0 || ranges.some((r) => r === null)) return null;
  return normalizeRanges(ranges as LineRange[]);
}

export function formatLineHashes(ranges: readonly LineRange[]): string {
  return ranges.map(formatLineHash).join(",");
}

/** Lines in all of an excerpt's ranges: what limits count. */
export function rangeLines(ranges: readonly LineRange[]): number {
  return ranges.reduce((n, r) => n + r.end - r.start + 1, 0);
}

/** `lines 4–7, 15–19`, or `line 4`, for a card's details. */
export function formatRangesLabel(ranges: readonly LineRange[]): string {
  if (ranges.length === 1) return formatLineLabel(ranges[0]!);
  return `lines ${ranges.map((r) => (r.start === r.end ? `${r.start}` : `${r.start}–${r.end}`)).join(", ")}`;
}

/** An excerpt's ranges: its `ranges` when it has several, else its one span. */
export function rangesOf(s: { startLine: number; endLine: number; ranges?: readonly LineRange[] | null }): LineRange[] {
  return s.ranges && s.ranges.length > 1 ? s.ranges.map((r) => ({ ...r })) : [{ start: s.startLine, end: s.endLine }];
}

/**
 * An excerpt split back into its ranges, each with its own lines. `code`
 * holds the ranges' lines one after another.
 */
export function segmentsOf(s: {
  startLine: number;
  endLine: number;
  code: string;
  ranges?: readonly LineRange[] | null;
}): { start: number; end: number; code: string }[] {
  const ranges = rangesOf(s);
  if (ranges.length === 1) return [{ ...ranges[0]!, code: s.code }];
  const lines = s.code.split("\n");
  let at = 0;
  return ranges.map((r) => {
    const n = r.end - r.start + 1;
    const code = lines.slice(at, at + n).join("\n");
    at += n;
    return { ...r, code };
  });
}

/**
 * The code field's ranges after a tap on line `n`. The first tap of a
 * range marks one line (and becomes the anchor); the next tap ends that
 * range. A tap inside a finished range removes it; a tap elsewhere starts
 * another range. Shift extends the last range instead.
 */
export function tapRanges(
  ranges: readonly LineRange[],
  anchor: number | null,
  n: number,
  shift = false,
): { ranges: LineRange[]; anchor: number | null } {
  if (anchor !== null) {
    const rest = ranges.filter((r) => !(r.start === anchor && r.end === anchor));
    return {
      ranges: normalizeRanges([...rest, { start: Math.min(anchor, n), end: Math.max(anchor, n) }]),
      anchor: null,
    };
  }
  const last = ranges[ranges.length - 1];
  if (shift && last) {
    const span = { start: Math.min(last.start, n), end: Math.max(last.end, n) };
    return { ranges: normalizeRanges([...ranges.slice(0, -1), span]), anchor: null };
  }
  const inside = ranges.findIndex((r) => n >= r.start && n <= r.end);
  if (inside !== -1) return { ranges: ranges.filter((_, i) => i !== inside), anchor: null };
  return { ranges: normalizeRanges([...ranges, { start: n, end: n }]), anchor: n };
}

/**
 * Checks several ranges for one excerpt: 2 to `MAX_RANGES`, sorted, apart
 * (a gap of at least a line), and `MAX_SNIPPET_LINES` lines in all.
 * Returns a message for the person, or null when they're fine.
 */
export function rangesProblem(ranges: readonly LineRange[]): string | null {
  if (ranges.length < 2) return "Several ranges need at least two.";
  if (ranges.length > MAX_RANGES) return `Choose at most ${MAX_RANGES} ranges of one file.`;
  for (const [i, r] of ranges.entries()) {
    if (!Number.isInteger(r.start) || !Number.isInteger(r.end) || r.start < 1 || r.end < r.start) {
      return "Invalid line range.";
    }
    const prev = ranges[i - 1];
    if (prev && r.start <= prev.end + 1) return "Ranges must be in order, with lines between them.";
  }
  if (rangeLines(ranges) > MAX_SNIPPET_LINES) return `Select at most ${MAX_SNIPPET_LINES} lines.`;
  return null;
}

/**
 * The selection after a tap or click on line `n`, in the reader and the
 * compare view. Shift extends from the anchor. On touch screens, where
 * there's no Shift, a second tap on another line while one line is
 * selected extends to it. Tapping the only selected line clears it;
 * anything else starts again at `n`.
 */
export function nextSelection(
  current: LineRange | null,
  anchor: number | null,
  n: number,
  how: { shift: boolean; touch: boolean },
): { range: LineRange | null; anchor: number | null } {
  const single = !!current && current.start === current.end;
  if (anchor !== null && (how.shift || (how.touch && single && n !== anchor))) {
    return { range: { start: Math.min(anchor, n), end: Math.max(anchor, n) }, anchor };
  }
  if (single && current!.start === n) return { range: null, anchor: null };
  return { range: { start: n, end: n }, anchor: n };
}

export function formatLineLabel(range: LineRange): string {
  return range.start === range.end ? `line ${range.start}` : `lines ${range.start}–${range.end}`;
}

/** Splits file text into lines the way editors number them. */
export function splitLines(text: string): string[] {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  // A trailing newline does not start a new numbered line.
  if (lines.length > 1 && lines[lines.length - 1] === "") lines.pop();
  return lines;
}

/** Returns the inclusive, 1-based line range, or null if it is out of bounds. */
export function sliceLines(text: string, range: LineRange): string | null {
  const lines = splitLines(text);
  if (range.start < 1 || range.end > lines.length || range.start > range.end) return null;
  return lines.slice(range.start - 1, range.end).join("\n");
}

export type GitHubBlobLink = {
  owner: string;
  repo: string;
  ref: string;
  path: string;
  range: LineRange | null;
};

/**
 * Parses a GitHub file link such as
 * `https://github.com/vercel/next.js/blob/canary/packages/next/README.md#L10-L20`.
 * Only refs without slashes are supported (branch names like `feat/x` are
 * ambiguous in GitHub URLs); commit SHAs always work.
 */
export function parseGitHubBlobUrl(input: string): GitHubBlobLink | null {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.hostname !== "github.com") return null;
  const parts = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
  const [owner, repo, kind, ref, ...rest] = parts;
  if (!owner || !repo || kind !== "blob" || !ref || rest.length === 0) return null;
  if (!isValidRepoPart(owner) || !isValidRepoPart(repo)) return null;
  const path = rest.join("/");
  if (!isSafeRepoPath(path)) return null;
  return { owner, repo, ref, path, range: url.hash ? parseLineHash(url.hash) : null };
}

export function repoKey(owner: string, repo: string): string {
  return `github:${owner.toLowerCase()}/${repo.toLowerCase()}`;
}

export function encodePath(path: string): string {
  return path.split("/").map(encodeURIComponent).join("/");
}

export function githubBlobUrl(
  owner: string,
  repo: string,
  ref: string,
  path: string,
  range?: LineRange | null,
): string {
  const base = `https://github.com/${owner}/${repo}/blob/${encodeURIComponent(ref)}/${encodePath(path)}`;
  return range ? `${base}#${formatLineHash(range)}` : base;
}

/** OpenHub reader URL for a file, optionally pinned to a line range. */
export function readerBlobUrl(
  owner: string,
  repo: string,
  ref: string,
  path: string,
  range?: LineRange | null,
): string {
  const base = `/repos/${owner}/${repo}/blob/${encodeURIComponent(ref)}/${encodePath(path)}`;
  return range ? `${base}#${formatLineHash(range)}` : base;
}

/**
 * The reader's compare view: `base...head`, the head as GitHub writes it
 * (`branch`, `fork-owner:branch`). With no head, the form to choose one.
 */
export function compareUrl(owner: string, repo: string, base: string, head: string | null): string {
  return `/repos/${owner}/${repo}/compare/${encodeURIComponent(head ? `${base}...${head}` : base)}`;
}

/** Reads `compareUrl`'s spec back: null when it isn't one. */
export function parseCompareSpec(spec: string): { base: string; head: string | null } | null {
  const [base, head, ...more] = spec.split("...");
  if (more.length > 0 || !base || /\s|\.\.|:/.test(base)) return null;
  if (head === undefined) return { base, head: null };
  if (!head || /\s|\.\./.test(head)) return null;
  return { base, head };
}

export function readerTreeUrl(owner: string, repo: string, ref?: string, path?: string): string {
  if (!ref) return `/repos/${owner}/${repo}`;
  const base = `/repos/${owner}/${repo}/tree/${encodeURIComponent(ref)}`;
  return path ? `${base}/${encodePath(path)}` : base;
}

const EXTENSION_LANGS: Record<string, string> = {
  ts: "typescript",
  mts: "typescript",
  cts: "typescript",
  tsx: "tsx",
  js: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  jsx: "jsx",
  py: "python",
  pyi: "python",
  rb: "ruby",
  rs: "rust",
  go: "go",
  java: "java",
  kt: "kotlin",
  kts: "kotlin",
  scala: "scala",
  swift: "swift",
  c: "c",
  h: "c",
  cc: "cpp",
  cpp: "cpp",
  cxx: "cpp",
  hpp: "cpp",
  hh: "cpp",
  cs: "csharp",
  fs: "fsharp",
  php: "php",
  lua: "lua",
  r: "r",
  jl: "julia",
  ex: "elixir",
  exs: "elixir",
  erl: "erlang",
  hs: "haskell",
  ml: "ocaml",
  clj: "clojure",
  dart: "dart",
  zig: "zig",
  nim: "nim",
  v: "v",
  sh: "shellscript",
  bash: "shellscript",
  zsh: "shellscript",
  fish: "fish",
  ps1: "powershell",
  sql: "sql",
  graphql: "graphql",
  gql: "graphql",
  proto: "proto",
  html: "html",
  htm: "html",
  vue: "vue",
  svelte: "svelte",
  astro: "astro",
  css: "css",
  scss: "scss",
  sass: "sass",
  less: "less",
  json: "json",
  jsonc: "jsonc",
  json5: "json5",
  yaml: "yaml",
  yml: "yaml",
  toml: "toml",
  xml: "xml",
  svg: "xml",
  ini: "ini",
  md: "markdown",
  mdx: "mdx",
  tex: "latex",
  diff: "diff",
  patch: "diff",
  tf: "hcl",
  hcl: "hcl",
  nix: "nix",
  sol: "solidity",
  wasm: "wasm",
  vim: "viml",
  dockerfile: "docker",
  prisma: "prisma",
};

const FILENAME_LANGS: Record<string, string> = {
  dockerfile: "docker",
  makefile: "make",
  gnumakefile: "make",
  cmakelists: "cmake",
  "cmakelists.txt": "cmake",
  gemfile: "ruby",
  rakefile: "ruby",
  justfile: "just",
  ".bashrc": "shellscript",
  ".zshrc": "shellscript",
  ".gitignore": "ini",
  ".env": "dotenv",
};

/** Best-effort language id (a Shiki language name) from a file path. */
export function languageFromPath(path: string): string {
  const name = (path.split("/").pop() ?? "").toLowerCase();
  if (FILENAME_LANGS[name]) return FILENAME_LANGS[name];
  const dot = name.lastIndexOf(".");
  if (dot <= 0 && !name.startsWith(".")) return "text";
  const ext = name.slice(dot + 1);
  return EXTENSION_LANGS[ext] ?? "text";
}

export function shortSha(sha: string): string {
  return sha.slice(0, 7);
}

/**
 * Parses a comma- or whitespace-separated list of site origins (the Convex
 * `SITE_URL`). Each entry is reduced to its origin, so trailing slashes,
 * paths and a missing scheme ("example.com") are tolerated. Invalid entries
 * are dropped.
 */
export function parseOrigins(value: string): string[] {
  const out = new Set<string>();
  for (const raw of value.split(/[\s,]+/)) {
    const entry = raw.trim().replace(/^["']|["']$/g, "");
    if (!entry) continue;
    const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(entry) ? entry : `https://${entry}`;
    try {
      const url = new URL(withScheme);
      if (url.protocol === "https:" || url.protocol === "http:") out.add(url.origin);
    } catch {
      // not a URL; skip it
    }
  }
  return [...out];
}

export type ReaderLocation = {
  owner: string;
  repo: string;
  /** "root" is `/repos/o/r` at the default branch. */
  mode: "root" | "tree" | "blob";
  /** null at the root, where the default branch applies. */
  ref: string | null;
  path: string;
};

/** Parses a reader pathname such as `/repos/o/r/blob/main/src/a.ts`. */
export function parseReaderPath(pathname: string): ReaderLocation | null {
  const parts = pathname.split("/").filter(Boolean);
  if (parts[0] !== "repos" || parts.length < 3) return null;
  let decoded: string[];
  try {
    decoded = parts.map((p) => decodeURIComponent(p));
  } catch {
    return null;
  }
  const [, owner, repo, mode, ref, ...rest] = decoded as [string, string, string, ...string[]];
  if (!isValidRepoPart(owner) || !isValidRepoPart(repo)) return null;
  if (mode === undefined) return { owner, repo, mode: "root", ref: null, path: "" };
  if ((mode !== "tree" && mode !== "blob") || !ref) return null;
  const path = rest.join("/");
  if (path && !isSafeRepoPath(path)) return null;
  if (mode === "blob" && !path) return null;
  return { owner, repo, mode, ref, path };
}

/** `a/b/c` → `["", "a", "a/b"]`: every folder above a path, starting at the root. */
export function parentDirs(path: string): string[] {
  const parts = path ? path.split("/") : [];
  const out = [""];
  for (let i = 1; i < parts.length; i++) out.push(parts.slice(0, i).join("/"));
  return out;
}

/**
 * GitHub logins mentioned as `@login` in post text, lowercased, at most
 * `limit`. Mentions inside code spans and blocks, and email addresses, don't
 * count.
 */
export function extractMentions(text: string, limit = 10): string[] {
  const prose = text.replace(/```[\s\S]*?(```|$)/g, " ").replace(/`[^`\n]*`/g, " ");
  const found = new Set<string>();
  for (const m of prose.matchAll(/(^|[^\w@/.-])@([A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38})(?![\w-])/g)) {
    found.add(m[2]!.toLowerCase());
    if (found.size >= limit) break;
  }
  return [...found];
}

export const MAX_MUTE_WORD_CHARS = 60;

/**
 * A muted word or phrase as stored: trimmed, inner spaces collapsed,
 * lowercased. Null if empty or longer than `MAX_MUTE_WORD_CHARS`.
 */
export function normalizeMuteWord(input: string): string | null {
  const word = input.trim().replace(/\s+/g, " ").toLowerCase();
  if (word.length === 0 || word.length > MAX_MUTE_WORD_CHARS) return null;
  return word;
}

/**
 * Whether `text` contains any of `words` as a whole word or phrase, ignoring
 * case: "go" matches "Go is fun" but not "good".
 */
export function matchesMutedWord(text: string, words: string[]): boolean {
  if (words.length === 0 || text.length === 0) return false;
  return words.some((word) => {
    const pattern = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+");
    return new RegExp(`(?<![\\p{L}\\p{N}_])${pattern}(?![\\p{L}\\p{N}_])`, "iu").test(text);
  });
}

/** Links in post text: http(s) URLs, whether bare or in Markdown. */
export function countLinks(text: string): number {
  return text.match(/\bhttps?:\/\/[^\s<>()\[\]]+/gi)?.length ?? 0;
}

/**
 * Lines the composer will attach, as carried in a `?s=` parameter: the
 * coordinates only. `sha` is null when only a branch or tag is known yet.
 */
export type SourceParam = {
  owner: string;
  repo: string;
  sha: string | null;
  ref: string | null;
  path: string;
  start: number;
  end: number;
  /** Several ranges of the file (lines 4–7 and 15–19); `start`–`end` is then their span. */
  ranges?: LineRange[];
};

/** Code chosen in the code field, as Write's address holds it: pinned to the commit it was read at. */
export function sourceParamFrom(s: {
  owner: string;
  repo: string;
  commitSha: string;
  ref: string | null;
  path: string;
  startLine: number;
  endLine: number;
  ranges?: LineRange[];
}): SourceParam {
  return {
    owner: s.owner,
    repo: s.repo,
    sha: s.commitSha,
    ref: s.ref,
    path: s.path,
    start: s.startLine,
    end: s.endLine,
    ...(s.ranges && s.ranges.length > 1 ? { ranges: s.ranges.map((r) => ({ ...r })) } : {}),
  };
}

/** `owner|repo|sha|ref|path|start|end`; an unknown sha or ref is empty. */
export function formatSourceParam(p: SourceParam): string {
  // Several ranges go where the start would: `4-7,15-19`, still followed by the span's end.
  const start =
    p.ranges && p.ranges.length > 1
      ? p.ranges.map((r) => (r.start === r.end ? r.start : `${r.start}-${r.end}`)).join(",")
      : p.start;
  return [p.owner, p.repo, p.sha ?? "", p.ref ?? "", p.path, start, p.end].join("|");
}

export function parseSourceParam(value: string): SourceParam | null {
  const parts = value.split("|");
  if (parts.length < 7) return null;
  const end = Number(parts.pop());
  const startField = parts.pop()!;
  const [owner, repo, sha, ref, ...rest] = parts as [string, string, string, string, ...string[]];
  const path = rest.join("|");
  if (!isValidRepoPart(owner) || !isValidRepoPart(repo) || !isSafeRepoPath(path)) return null;
  if (sha !== "" && !isFullSha(sha)) return null;
  const base = { owner, repo, sha: sha || null, ref: ref || null, path };
  if (startField.includes(",")) {
    const ranges = startField.split(",").map((part) => {
      const m = /^(\d{1,6})(?:-(\d{1,6}))?$/.exec(part);
      return m ? { start: Number(m[1]), end: Number(m[2] ?? m[1]) } : null;
    });
    if (ranges.some((r) => r === null)) return null;
    const list = ranges as LineRange[];
    if (rangesProblem(list) !== null || list[list.length - 1]!.end !== end) return null;
    return { ...base, start: list[0]!.start, end, ranges: list };
  }
  const start = Number(startField);
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end < start) return null;
  if (end - start + 1 > MAX_SNIPPET_LINES) return null;
  return { ...base, start, end };
}

/** Total lines across ranges, for the per-post limit. */
export function totalLines(
  sources: { startLine: number; endLine: number; ranges?: readonly LineRange[] | null }[],
): number {
  return sources.reduce((n, s) => n + rangeLines(rangesOf(s)), 0);
}

/** Write keeps each thread part's code in its own parameter: `s`, `s1`, `s2`… */
export const MAX_COMPOSE_PARTS = 10;

/** Bookmark folders a person can have, and how long a name can be. */
export const MAX_FOLDERS = 50;
export const MAX_FOLDER_NAME = 40;

/** How long a snippet's private note can be. */
export const MAX_SNIPPET_NOTE = 2_000;

/** Profile limits. */
export const MAX_BIO = 160;
export const MAX_WEBSITE = 200;

/**
 * A website as typed into a profile, made into an https URL, or null when
 * it isn't one. `example.com` becomes `https://example.com`.
 */
export function normalizeWebsite(input: string): string | null {
  const text = input.trim();
  if (!text || text.length > MAX_WEBSITE || /\s/.test(text)) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (!url.hostname.includes(".") || url.username || url.password) return null;
    url.protocol = "https:";
    return url.toString().replace(/\/$/, "");
  } catch {
    return null;
  }
}

/** Search queries longer than this are cut. */
export const MAX_SEARCH_CHARS = 100;

/** What post search matches: the text, then each quoted repository and path. */
export function postSearchText(
  body: string,
  sources: readonly { owner: string; repo: string; path: string }[],
): string {
  const code = sources.map(
    (s) => `${s.owner}/${s.repo} ${s.owner} ${s.repo} ${s.path} ${s.path.replace(/[/._-]+/g, " ")}`,
  );
  return [body, ...code].join("\n").slice(0, 8_000);
}

/** What people search matches: the login, its parts, and the name. */
export function userSearchText(login: string, name: string | null): string {
  return [login, login.replace(/[-_]+/g, " "), name ?? ""].join(" ").trim();
}

/** Collection limits. */
export const MAX_COLLECTIONS = 100;
export const MAX_COLLECTION_ITEMS = 500;
export const MAX_COLLECTION_TITLE = 80;
export const MAX_COLLECTION_DESCRIPTION = 500;
export const MAX_ITEM_NOTE = 500;
const MAX_SLUG = 60;

/**
 * Where a dragged item lands in a list: the index of the item it goes
 * before, from the middles of the rows (in page coordinates, as they were
 * when the drag began) and the pointer's height. Null for the end.
 */
export function dropBefore(middles: readonly number[], y: number, from: number): number | null {
  for (let i = 0; i < middles.length; i++) {
    if (i !== from && y < middles[i]!) return i;
  }
  return null;
}

/** Whether dropping item `from` before `before` (null: the end) leaves the list as it was. */
export function isSameSpot(from: number, before: number | null, length: number): boolean {
  return before === null ? from === length - 1 : before === from || before === from + 1;
}

/** The list with one item moved before another (null: to the end), for showing a move before the server has it. */
export function moveBefore<T>(list: readonly T[], id: string, beforeId: string | null, key: (t: T) => string): T[] {
  const item = list.find((t) => key(t) === id);
  if (item === undefined || id === beforeId) return [...list];
  const rest = list.filter((t) => key(t) !== id);
  const at = beforeId === null ? -1 : rest.findIndex((t) => key(t) === beforeId);
  if (at < 0) return beforeId === null ? [...rest, item] : [...list];
  return [...rest.slice(0, at), item, ...rest.slice(at)];
}

/** A URL-safe slug from a title: lowercase letters, digits and single hyphens. */
export function slugify(title: string): string {
  const slug = title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_SLUG)
    .replace(/-+$/, "");
  return slug || "collection";
}

export function partParam(index: number): string {
  return index === 0 ? "s" : `s${index}`;
}

/** The query parameter holding a poll option's code: `o0`…`o3` on the first part, `p1o0`… on later ones. */
export function optionParam(index: number, part = 0): string {
  return part === 0 ? `o${index}` : `p${part}o${index}`;
}

/** The query parameters holding a part's change and its file: `change`/`file`, then `change1`/`file1`… */
export function changeParam(part: number): string {
  return part === 0 ? "change" : `change${part}`;
}

export function fileParam(part: number): string {
  return part === 0 ? "file" : `file${part}`;
}

/** A part's section of its change: rows of the file's diff (`slicePatch`), as `3-9`. */
export function sectionParam(part: number): string {
  return part === 0 ? "section" : `section${part}`;
}

/**
 * The composer's query string: each part's sources in order, its poll
 * options' code and its change, and what the post replies to or quotes.
 */
export function composeSearch(target: {
  parts: SourceParam[][];
  /** Each part's poll options' code, or null, in option order. */
  options?: (SourceParam | null)[][];
  /** Each part's change (`formatChangeParam`) and file, and the rows of its diff if only a section, or null. */
  changes?: ({ change: string; file: string; section?: LineRange | null } | null)[];
  replyTo?: string | null;
  quote?: string | null;
  /** A diff post's change (`formatChangeParam`) and file. */
  change?: string | null;
  file?: string | null;
}): string {
  const q = new URLSearchParams();
  target.parts.forEach((sources, i) => {
    for (const s of sources) q.append(partParam(i), formatSourceParam(s));
  });
  target.options?.forEach((options, part) =>
    options.forEach((s, i) => {
      if (s) q.set(optionParam(i, part), formatSourceParam(s));
    }),
  );
  // `change` and `file` alone are the first part's, as older links have them.
  const changes = target.changes ?? [
    target.change && target.file ? { change: target.change, file: target.file } : null,
  ];
  changes.forEach((c, part) => {
    if (!c) return;
    q.set(changeParam(part), c.change);
    q.set(fileParam(part), c.file);
    if (c.section) q.set(sectionParam(part), formatSection(c.section));
  });
  if (target.replyTo) q.set("replyTo", target.replyTo);
  if (target.quote) q.set("quote", target.quote);
  return q.toString();
}

/*
 * Topic and language tags. A post about code is tagged with its first
 * repository's GitHub topics (`t:<topic>`) and primary language
 * (`l:<language>`), lowercased, at most `MAX_POST_TAGS` in all.
 */

export const MAX_POST_TAGS = 10;

const TOPIC_RE = /^[a-z0-9][a-z0-9-]{0,49}$/;
const LANGUAGE_RE = /^[a-z0-9][a-z0-9+#. -]{0,39}$/;

export type TagKind = "topic" | "language";

export function isValidTopic(topic: string): boolean {
  return TOPIC_RE.test(topic);
}

export function isValidLanguage(language: string): boolean {
  return LANGUAGE_RE.test(language);
}

export function topicTag(topic: string): string {
  return `t:${topic.toLowerCase()}`;
}

export function languageTag(language: string): string {
  return `l:${language.toLowerCase()}`;
}

/** The tags a repository gives its posts: the language first, then topics. */
export function repoTagsFrom(topics: readonly string[], language: string | null): string[] {
  const tags: string[] = [];
  if (language && isValidLanguage(language.toLowerCase())) tags.push(languageTag(language));
  for (const t of topics) {
    if (tags.length >= MAX_POST_TAGS) break;
    const tag = topicTag(t);
    if (isValidTopic(t.toLowerCase()) && !tags.includes(tag)) tags.push(tag);
  }
  return tags;
}

/** How many topics and languages one person can follow. */
export const MAX_TAG_FOLLOWS = 100;

/** How many languages a profile shows. */
export const PROFILE_LANGUAGES = 3;

/**
 * A person's top languages from their own public GitHub repositories, as
 * `l:` tags: the primary language most of them use, forks left out. Ties go
 * to the language of the more recently pushed repository (GitHub lists them
 * that way).
 */
export function topLanguages(
  repos: readonly { language: string | null; fork: boolean }[],
  limit = PROFILE_LANGUAGES,
): string[] {
  const counts = new Map<string, number>();
  for (const r of repos) {
    if (r.fork || !r.language) continue;
    const name = r.language.toLowerCase();
    if (!isValidLanguage(name)) continue;
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  // Map keeps first-seen order, and sort is stable, so ties keep it.
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([name]) => languageTag(name));
}

/** `t:rust` → `{ kind: "topic", name: "rust" }`; null if malformed. */
export function parseTag(tag: string): { kind: TagKind; name: string } | null {
  const name = tag.slice(2);
  if (tag.startsWith("t:") && isValidTopic(name)) return { kind: "topic", name };
  if (tag.startsWith("l:") && isValidLanguage(name)) return { kind: "language", name };
  return null;
}

/** The page for a tag: `/t/<topic>` or `/lang/<language>`. */
export function tagHref(tag: string): string {
  const parsed = parseTag(tag);
  if (!parsed) return "/explore";
  return parsed.kind === "topic" ? `/t/${parsed.name}` : `/lang/${encodeURIComponent(parsed.name)}`;
}

/** How long after posting its author may edit a post's text. */
export const EDIT_WINDOW_MS = 10 * 60 * 1000;
/** How many times a post's text may be edited. */
export const MAX_EDITS = 5;

/*
 * Hashtags. `#topic` in a post's prose names a topic, with the topic rules
 * and at least one letter, so `#123` isn't one. A `#` after a letter, digit,
 * `&`, `/` or another `#` (an anchor, an entity, `C#`) doesn't start one.
 */

const HASHTAG_RE = /(^|[^\w#&/])#([A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,49})(?![\w-])/g;

/** Each hashtag in a piece of prose (no code), with where its `#` starts and its length. */
export function findHashtags(prose: string): { index: number; length: number; topic: string }[] {
  const found: { index: number; length: number; topic: string }[] = [];
  for (const m of prose.matchAll(HASHTAG_RE)) {
    const topic = m[2]!.toLowerCase();
    if (!/[a-z]/.test(topic) || !isValidTopic(topic)) continue;
    found.push({ index: m.index! + m[1]!.length, length: m[2]!.length + 1, topic });
  }
  return found;
}

/** A post's hashtags, lowercased and in order, ignoring code. */
export function extractHashtags(text: string, limit = MAX_POST_TAGS): string[] {
  const prose = text.replace(/```[\s\S]*?(```|$)/g, " ").replace(/`[^`\n]*`/g, " ");
  const found: string[] = [];
  for (const { topic } of findHashtags(prose)) {
    if (found.length >= limit) break;
    if (!found.includes(topic)) found.push(topic);
  }
  return found;
}

/** A post's tags: its repository's first, then its hashtags, at most `MAX_POST_TAGS`. */
export function postTagsFrom(repoTags: readonly string[], body: string): string[] {
  const tags = repoTags.slice(0, MAX_POST_TAGS);
  for (const topic of extractHashtags(body)) {
    if (tags.length >= MAX_POST_TAGS) break;
    const tag = topicTag(topic);
    if (!tags.includes(tag)) tags.push(tag);
  }
  return tags;
}

// First path segments on github.com that aren't owners.
const GITHUB_RESERVED = new Set(
  "about apps codespaces collections enterprise events explore features login logout marketplace new notifications orgs organizations pricing pulls issues search settings sponsors topics trending".split(
    " ",
  ),
);

/**
 * The reader URL for a link to a public GitHub repository, folder or file
 * (keeping a file's line range), or null for any other link. Refs with a
 * slash can't be told apart from the path, so the first segment is the ref.
 */
export function readerUrlForGitHub(href: string): string | null {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || (url.hostname !== "github.com" && url.hostname !== "www.github.com")) return null;
  let parts: string[];
  try {
    parts = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
  } catch {
    return null;
  }
  const [owner, rawRepo, kind, ref, ...rest] = parts;
  const repo = rawRepo?.replace(/\.git$/, "");
  if (!owner || !repo || GITHUB_RESERVED.has(owner.toLowerCase())) return null;
  if (!isValidRepoPart(owner) || !isValidRepoPart(repo)) return null;
  if (kind === undefined) return readerTreeUrl(owner, repo);
  if (!ref) return null;
  const path = rest.join("/");
  if (path && !isSafeRepoPath(path)) return null;
  if (kind === "tree") return readerTreeUrl(owner, repo, ref, path || undefined);
  if (kind === "blob" && path) return readerBlobUrl(owner, repo, ref, path, url.hash ? parseLineHash(url.hash) : null);
  return null;
}

/** Top-level paths OpenHub serves itself: a GitHub owner with one of these names can't be swapped. */
export const OPENHUB_ROUTES = new Set(
  "admin api auth badge bookmarks compose digest embed explore lang notifications posts repos rss settings signin snippets t u welcome".split(
    " ",
  ),
);

/**
 * The GitHub URL swap (F52): where `https://<openhub>/<path>` should land
 * when `<path>` is a GitHub path, or null for a 404. Files and folders open
 * in the reader (the browser keeps the `#L10-L20` fragment across the
 * redirect), commits and comparisons open in Write, and any other page of a
 * repository opens the repository. A bare `/<owner>` opens the owner's page
 * (F53). `pathname` is the raw, encoded path.
 */
export function swapTarget(pathname: string): string | null {
  let parts: string[];
  try {
    parts = pathname.split("/").filter(Boolean).map(decodeURIComponent);
  } catch {
    return null;
  }
  const [owner, rawRepo, kind, ref, ...rest] = parts;
  const repo = rawRepo?.replace(/\.git$/, "");
  if (!owner) return null;
  const lower = owner.toLowerCase();
  if (GITHUB_RESERVED.has(lower) || OPENHUB_ROUTES.has(lower)) return null;
  if (!repo) return isGitHubLogin(owner) ? `/repos/${owner}` : null;
  if (!isValidRepoPart(owner) || !isValidRepoPart(repo)) return null;
  const path = rest.join("/");
  if (path && !isSafeRepoPath(path)) return null;
  if (kind === "tree" && ref) return readerTreeUrl(owner, repo, ref, path || undefined);
  if ((kind === "blob" || kind === "blame" || kind === "raw") && ref) {
    return path ? readerBlobUrl(owner, repo, ref, path) : readerTreeUrl(owner, repo, ref);
  }
  if (kind === "commit" || kind === "compare") {
    const link = `https://github.com/${parts.slice(0, 4).map(encodeURIComponent).join("/")}${path ? `/${encodePath(path)}` : ""}`;
    if (parseGitHubChangeUrl(link)) return `/compose?link=${encodeURIComponent(link)}`;
  }
  return readerTreeUrl(owner, repo);
}

/*
 * Polls: 2–4 options of up to 50 characters, open for one of four
 * durations. One vote each, never changed.
 */
export const MIN_POLL_OPTIONS = 2;
export const MAX_POLL_OPTIONS = 4;
export const MAX_POLL_OPTION_CHARS = 50;
export const POLL_DURATIONS = [
  { ms: 60 * 60 * 1000, label: "1h" },
  { ms: 24 * 60 * 60 * 1000, label: "1d" },
  { ms: 3 * 24 * 60 * 60 * 1000, label: "3d" },
  { ms: 7 * 24 * 60 * 60 * 1000, label: "7d" },
] as const;

/** Drafts kept on the server per person; saving another drops the oldest. */
export const MAX_DRAFTS = 20;
/** Scheduled posts waiting per person. */
export const MAX_SCHEDULED = 10;
/** How soon and how far ahead a post can be scheduled. */
export const MIN_SCHEDULE_MS = 5 * 60 * 1000;
export const MAX_SCHEDULE_MS = 30 * 24 * 60 * 60 * 1000;

/*
 * Suggested changes: the author's proposed replacement for quoted lines.
 * The original is always fetched by the server; the proposal is the
 * author's own text and is always shown as a suggestion.
 */
export const MAX_SUGGESTION_LINES = 200;
export const MAX_SUGGESTION_CHARS = 12_000;

export type DiffLine = { kind: "same" | "add" | "del"; text: string };

/** A line diff of `a` into `b` (longest common subsequence), deletions before additions. */
export function diffLines(a: string, b: string): DiffLine[] {
  const x = a.split("\n");
  const y = b.split("\n");
  const n = x.length;
  const m = y.length;
  // lcs[i][j]: the longest common subsequence of x[i..] and y[j..].
  const lcs: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lcs[i]![j] = x[i] === y[j] ? lcs[i + 1]![j + 1]! + 1 : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!);
    }
  }
  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (x[i] === y[j]) {
      out.push({ kind: "same", text: x[i]! });
      i++;
      j++;
    } else if (lcs[i + 1]![j]! >= lcs[i]![j + 1]!) {
      out.push({ kind: "del", text: x[i++]! });
    } else {
      out.push({ kind: "add", text: y[j++]! });
    }
  }
  while (i < n) out.push({ kind: "del", text: x[i++]! });
  while (j < m) out.push({ kind: "add", text: y[j++]! });
  return out;
}

/** A proposal as stored: Unix line endings, no trailing newline. */
export function normalizeProposal(code: string): string {
  return code.replace(/\r\n?/g, "\n").replace(/\n+$/, "");
}

/*
 * Diff posts: one file's change in a commit, or between two commits,
 * fetched from GitHub by the server at full SHAs.
 */
export const MAX_DIFF_LINES = 300;

/** A repository a comparison's head lives in, when it is a fork of the base repository. */
export type ForkRef = { owner: string; repo: string };

export type ChangeLink = {
  owner: string;
  repo: string;
  base: string | null;
  head: string;
  /** Set when the head is in a fork (a comparison only). */
  fork?: ForkRef | null;
};

/**
 * Splits a comparison's head as GitHub writes it: `ref`, `fork-owner:ref`
 * or `fork-owner:fork-repo:ref`. A fork with the base's own owner and name
 * is no fork.
 */
export function parseCompareHead(
  head: string,
  base: { owner: string; repo: string },
): { head: string; fork: ForkRef | null } | null {
  const parts = head.trim().split(":");
  if (parts.length > 3 || parts.some((p) => p.length === 0)) return null;
  if (parts.length === 1) return { head: parts[0]!, fork: null };
  const owner = parts[0]!;
  const repo = parts.length === 3 ? parts[1]! : base.repo;
  if (!isValidRepoPart(owner) || !isValidRepoPart(repo)) return null;
  const fork =
    owner.toLowerCase() === base.owner.toLowerCase() && repo.toLowerCase() === base.repo.toLowerCase()
      ? null
      : { owner, repo };
  return { head: parts[parts.length - 1]!, fork };
}

/** The head as GitHub's compare API takes it: `ref`, `owner:ref` or `owner:repo:ref` for a fork. */
export function compareHeadSpec(repo: string, head: string, fork: ForkRef | null | undefined): string {
  if (!fork) return head;
  return fork.repo === repo ? `${fork.owner}:${head}` : `${fork.owner}:${fork.repo}:${head}`;
}

/**
 * Write's Compare form: a repository (`owner/repo` or a GitHub link to it),
 * a base and a head, each a branch, tag or commit; the head may be in a fork
 * (`fork-owner:branch`). Returns null when any part is malformed.
 */
export function parseCompareInput(repoInput: string, base: string, head: string): ChangeLink | null {
  const asLink = parseGitHubRepoInput(repoInput);
  if (!asLink) return null;
  const b = base.trim();
  if (!b || /\s|\.\./.test(b) || b.includes(":")) return null;
  const h = parseCompareHead(head, asLink);
  if (!h || /\s|\.\./.test(h.head)) return null;
  return { owner: asLink.owner, repo: asLink.repo, base: b, head: h.head, fork: h.fork };
}

/** `owner/repo`, or a github.com link to a repository or anything in it. */
export function parseGitHubRepoInput(input: string): { owner: string; repo: string } | null {
  const text = input.trim();
  let path = text;
  if (/^https?:\/\//i.test(text)) {
    try {
      const url = new URL(text);
      if (url.hostname !== "github.com" && url.hostname !== "www.github.com") return null;
      path = url.pathname;
    } catch {
      return null;
    }
  }
  const [owner, repo] = path.replace(/^\/+/, "").split("/");
  const name = repo?.replace(/\.git$/, "");
  if (!owner || !name || !isValidRepoPart(owner) || !isValidRepoPart(name)) return null;
  return { owner, repo: name };
}

/**
 * Parses a GitHub commit link (`/o/r/commit/<sha>`) or compare link
 * (`/o/r/compare/<base>...<head>`, the head perhaps in a fork). Refs are
 * resolved to SHAs later.
 */
export function parseGitHubChangeUrl(input: string): ChangeLink | null {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || (url.hostname !== "github.com" && url.hostname !== "www.github.com")) return null;
  const [owner, repo, kind, ...rest] = url.pathname.split("/").filter(Boolean);
  if (!owner || !repo || !isValidRepoPart(owner) || !isValidRepoPart(repo)) return null;
  const spec = decodeURIComponent(rest.join("/"));
  if (kind === "commit" && /^[0-9a-f]{7,40}$/i.test(spec)) return { owner, repo, base: null, head: spec, fork: null };
  if (kind === "compare") {
    const m = spec.match(/^(\S+?)\.{2,3}(\S+)$/);
    const head = m ? parseCompareHead(m[2]!, { owner, repo }) : null;
    if (m && head && !m[1]!.includes(":")) return { owner, repo, base: m[1]!, head: head.head, fork: head.fork };
  }
  return null;
}

/**
 * Write's `change` parameter, at full SHAs: `owner/repo/head`,
 * `owner/repo/base...head`, or `owner/repo/base...fork-owner:fork-repo:head`.
 */
export function formatChangeParam(c: ChangeLink): string {
  const head = c.fork ? `${c.fork.owner}:${c.fork.repo}:${c.head}` : c.head;
  return `${c.owner}/${c.repo}/${c.base ? `${c.base}...` : ""}${head}`;
}

export function parseChangeParam(value: string): (ChangeLink & { fork: ForkRef | null }) | null {
  const m = value.match(/^([^/]+)\/([^/]+)\/(?:([0-9a-f]{40})\.\.\.(?:([^/:]+):([^/:]+):)?)?([0-9a-f]{40})$/i);
  if (!m || !isValidRepoPart(m[1]!) || !isValidRepoPart(m[2]!)) return null;
  if (m[4] !== undefined && (!isValidRepoPart(m[4]) || !isValidRepoPart(m[5]!))) return null;
  return {
    owner: m[1]!,
    repo: m[2]!,
    base: m[3]?.toLowerCase() ?? null,
    head: m[6]!.toLowerCase(),
    fork: m[4] !== undefined ? { owner: m[4], repo: m[5]! } : null,
  };
}

export type PatchLine =
  | { kind: "hunk"; text: string }
  | { kind: "add" | "del" | "same"; text: string; oldLine: number | null; newLine: number | null };

/** `3-9`, or `4` for one row. */
export function formatSection(r: LineRange): string {
  return r.start === r.end ? String(r.start) : `${r.start}-${r.end}`;
}

export function parseSection(value: string | null | undefined): LineRange | null {
  const m = /^(\d{1,4})(?:-(\d{1,4}))?$/.exec(value ?? "");
  if (!m) return null;
  const a = Number(m[1]);
  const b = m[2] === undefined ? a : Number(m[2]);
  if (a < 1 || b < 1) return null;
  return { start: Math.min(a, b), end: Math.max(a, b) };
}

/**
 * The rows a section of a diff counts: every added, removed and unchanged
 * line, in order, without hunk headers. Row `n` here is row `n` in the
 * reader's compare view and in `slicePatch`.
 */
export function patchRows(patch: string): Exclude<PatchLine, { kind: "hunk" }>[] {
  return parsePatch(patch).filter((l): l is Exclude<PatchLine, { kind: "hunk" }> => l.kind !== "hunk");
}

/**
 * Part of one file's patch: rows `start`–`end` (1-based, as `patchRows`),
 * rewritten as a patch of their own with fresh hunk headers, so a post can
 * show a section of a long change. Null when the range is outside the
 * patch or holds no added or removed line (that is code, not a change).
 */
export function slicePatch(
  patch: string,
  range: LineRange,
): { patch: string; additions: number; deletions: number } | null {
  // Each row with its hunk and the old and new positions it starts at.
  type Row = { hunk: number; kind: "add" | "del" | "same"; text: string; oldAt: number; newAt: number };
  const rows: Row[] = [];
  let hunk = -1;
  let oldAt = 0;
  let newAt = 0;
  for (const line of patch.split("\n")) {
    const h = line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (h) {
      hunk++;
      oldAt = Number(h[1]);
      newAt = Number(h[2]);
    } else if (line.startsWith("\\")) {
      continue;
    } else if (hunk >= 0) {
      const kind = line.startsWith("+") ? "add" : line.startsWith("-") ? "del" : "same";
      rows.push({ hunk, kind, text: line, oldAt, newAt });
      if (kind !== "add") oldAt++;
      if (kind !== "del") newAt++;
    }
  }
  if (range.start < 1 || range.end > rows.length || range.start > range.end) return null;
  const picked = rows.slice(range.start - 1, range.end);
  if (!picked.some((r) => r.kind !== "same")) return null;
  const out: string[] = [];
  let additions = 0;
  let deletions = 0;
  for (let i = 0; i < picked.length;) {
    let j = i;
    while (j + 1 < picked.length && picked[j + 1]!.hunk === picked[i]!.hunk) j++;
    const group = picked.slice(i, j + 1);
    const oldCount = group.filter((r) => r.kind !== "add").length;
    const newCount = group.filter((r) => r.kind !== "del").length;
    out.push(`@@ -${group[0]!.oldAt},${oldCount} +${group[0]!.newAt},${newCount} @@`);
    for (const r of group) {
      out.push(r.text);
      if (r.kind === "add") additions++;
      if (r.kind === "del") deletions++;
    }
    i = j + 1;
  }
  return { patch: out.join("\n"), additions, deletions };
}

/** Splits a unified diff patch into lines with their old and new numbers. */
export function parsePatch(patch: string): PatchLine[] {
  const out: PatchLine[] = [];
  let oldLine = 0;
  let newLine = 0;
  for (const line of patch.split("\n")) {
    const hunk = line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (hunk) {
      oldLine = Number(hunk[1]);
      newLine = Number(hunk[2]);
      out.push({ kind: "hunk", text: line });
    } else if (line.startsWith("+")) {
      out.push({ kind: "add", text: line.slice(1), oldLine: null, newLine: newLine++ });
    } else if (line.startsWith("-")) {
      out.push({ kind: "del", text: line.slice(1), oldLine: oldLine++, newLine: null });
    } else if (line.startsWith("\\")) {
      continue; // "\ No newline at end of file"
    } else {
      out.push({ kind: "same", text: line.slice(1), oldLine: oldLine++, newLine: newLine++ });
    }
  }
  return out;
}

/*
 * Images on posts (F9). Uploaded to Convex storage, checked when the post is
 * published. SVG is not accepted: it can carry script.
 */

export const MAX_IMAGES = 4;
/** A post's video (F9): its only attachment, MP4 or WebM, up to 50 MB and 60 seconds. */
export const VIDEO_TYPES = ["video/mp4", "video/webm"] as const;
export const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
export const MAX_VIDEO_MS = 60_000;

export function isVideoType(type: string | null | undefined): boolean {
  return (VIDEO_TYPES as readonly string[]).includes(type ?? "");
}

/** `0:42` for a video's length. */
export function formatDuration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"] as const;

export function isImageType(type: string | null | undefined): boolean {
  return !!type && (IMAGE_TYPES as readonly string[]).includes(type.toLowerCase());
}

/*
 * The file picker's ranking (F18). A query matches a path when it is a
 * substring of it, or failing that a subsequence of its characters. Matches
 * in the file name beat matches in folders, earlier beats later, and
 * shorter paths win ties.
 */
function pathScore(path: string, q: string): number | null {
  const lower = path.toLowerCase();
  const slash = lower.lastIndexOf("/");
  const base = lower.slice(slash + 1);
  if (base === q) return 10_000;
  if (base.startsWith(q)) return 8_000 - base.length;
  const inBase = base.indexOf(q);
  if (inBase >= 0) return 6_000 - inBase;
  const inPath = lower.indexOf(q);
  if (inPath >= 0) return 4_000 - inPath;
  // Subsequence: every character in order; fewer gaps score higher.
  let at = -1;
  let gaps = 0;
  for (const ch of q) {
    const next = lower.indexOf(ch, at + 1);
    if (next < 0) return null;
    if (at >= 0 && next > at + 1) gaps++;
    at = next;
  }
  return 2_000 - gaps * 20 - (at <= slash ? 500 : 0);
}

/** The best `limit` paths for a query; with no query, the shallowest first. */
export function rankPaths(paths: readonly string[], query: string, limit = 50): string[] {
  const q = query.trim().toLowerCase().replace(/\s+/g, "");
  const depth = (p: string) => p.split("/").length;
  if (!q) {
    return [...paths].sort((a, b) => depth(a) - depth(b) || a.localeCompare(b)).slice(0, limit);
  }
  const scored: { path: string; score: number }[] = [];
  for (const path of paths) {
    const score = pathScore(path, q);
    if (score !== null) scored.push({ path, score });
  }
  return scored
    .sort((a, b) => b.score - a.score || a.path.length - b.path.length || a.path.localeCompare(b.path))
    .slice(0, limit)
    .map((s) => s.path);
}

/*
 * Suggestions in Write's Compare form: branches and tags as they're typed.
 */

export type RefName = { name: string; tag: boolean };

/**
 * Ranks branch and tag names against what was typed: exact, then prefix,
 * then contains (ignoring case); the default branch first among equals,
 * then branches before tags, then the order given. With nothing typed, the
 * default branch leads.
 */
export function rankRefs(refs: RefName[], typed: string, defaultBranch: string | null, limit = 8): RefName[] {
  const q = typed.trim().toLowerCase();
  const scored: { ref: RefName; score: number; at: number }[] = [];
  for (const [at, ref] of refs.entries()) {
    const name = ref.name.toLowerCase();
    let score: number;
    if (!q) score = 1;
    else if (name === q) score = 4;
    else if (name.startsWith(q)) score = 3;
    else if (name.includes(q)) score = 2;
    else continue;
    if (ref.name === defaultBranch && !ref.tag) score += 0.5;
    if (!ref.tag) score += 0.25;
    scored.push({ ref, score, at });
  }
  // Among equals, GitHub's own order: branches by name, tags newest first.
  return scored
    .sort((a, b) => b.score - a.score || a.at - b.at)
    .slice(0, limit)
    .map((s) => s.ref);
}

/**
 * Where a Compare head's suggestions come from: the repository itself, or a
 * fork named before a colon (`fork-owner:branch`, `fork-owner:fork-repo:branch`).
 * `prefix` goes back in front of a chosen name; `typed` is the part to match.
 */
export function compareHeadTarget(
  head: string,
  repo: { owner: string; repo: string },
): { owner: string; repo: string; prefix: string; typed: string } | null {
  const parts = head.split(":");
  if (parts.length === 1) return { ...repo, prefix: "", typed: head };
  const [owner, second, third] = parts as [string, string, string | undefined];
  if (!isValidRepoPart(owner)) return null;
  if (parts.length === 2) return { owner, repo: repo.repo, prefix: `${owner}:`, typed: second };
  if (parts.length === 3 && isValidRepoPart(second)) {
    return { owner, repo: second, prefix: `${owner}:${second}:`, typed: third ?? "" };
  }
  return null;
}

/*
 * Explore's repository filters (F37). They live in the URL (`lang`,
 * `stars`, `active`, `discussed`, `sort`) and become GitHub search
 * qualifiers here; a qualifier of the same kind typed in the box gives way
 * to the filter.
 */

export const STAR_FILTERS = { "100": 100, "1k": 1000, "10k": 10000 } as const;
export type StarFilter = keyof typeof STAR_FILTERS;
export type RepoSort = "best" | "stars" | "updated";
export type RepoFilters = {
  lang: string | null;
  stars: StarFilter | null;
  /** Pushed in the last 30 days. */
  active: boolean;
  /** Only repositories with posts on OpenHub (applied after the search). */
  discussed: boolean;
  sort: RepoSort;
};
export const ACTIVE_DAYS = 30;
/** Posts counted per repository for Explore's results; more shows as "100+". */
export const DISCUSSED_CAP = 100;
/** Languages offered in the filter menu; any valid language works in the URL. */
export const FILTER_LANGUAGES = [
  "c",
  "c#",
  "c++",
  "go",
  "java",
  "javascript",
  "kotlin",
  "php",
  "python",
  "ruby",
  "rust",
  "swift",
  "typescript",
  "zig",
];

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Reads the filters from search parameters, ignoring anything malformed. */
export function parseRepoFilters(params: Record<string, string | string[] | undefined>): RepoFilters {
  const lang = first(params.lang)?.trim().toLowerCase() ?? "";
  const stars = first(params.stars) ?? "";
  const sort = first(params.sort) ?? "";
  return {
    lang: lang && isValidLanguage(lang) ? lang : null,
    stars: stars in STAR_FILTERS ? (stars as StarFilter) : null,
    active: first(params.active) === "1",
    discussed: first(params.discussed) === "1",
    sort: sort === "stars" || sort === "updated" ? sort : "best",
  };
}

/** The filters as search parameters, leaving defaults out. */
export function repoFilterParams(f: RepoFilters): Record<string, string> {
  const out: Record<string, string> = {};
  if (f.lang) out.lang = f.lang;
  if (f.stars) out.stars = f.stars;
  if (f.active) out.active = "1";
  if (f.discussed) out.discussed = "1";
  if (f.sort !== "best") out.sort = f.sort;
  return out;
}

/**
 * The GitHub search for a typed query and the filters: `q` with the filter
 * qualifiers added (and typed ones of the same kind removed), and the sort.
 */
export function repoSearchQuery(
  typed: string,
  f: RepoFilters,
  now: number,
): { q: string; sort: "stars" | "updated" | null } {
  let q = typed.trim();
  const strip = (name: string) => {
    q = q.replace(new RegExp(`(^|\\s)${name}:("[^"]*"|\\S+)`, "gi"), " ");
  };
  const parts: string[] = [];
  if (f.lang) {
    strip("language");
    parts.push(`language:${/[\s#+]/.test(f.lang) ? `"${f.lang}"` : f.lang}`);
  }
  if (f.stars) {
    strip("stars");
    parts.push(`stars:>=${STAR_FILTERS[f.stars]}`);
  }
  if (f.active) {
    strip("pushed");
    const since = new Date(now - ACTIVE_DAYS * 86_400_000).toISOString().slice(0, 10);
    parts.push(`pushed:>=${since}`);
  }
  q = [q.replace(/\s+/g, " ").trim(), ...parts].filter(Boolean).join(" ");
  return { q, sort: f.sort === "best" ? null : f.sort };
}

/*
 * Readable picks (F40): small, tidy public repositories that are good to
 * read first. A daily cron searches GitHub once per language in
 * `PICK_LANGUAGES`, reads the root folder of the top results, and scores
 * them with `readableScore`.
 */

/** One GitHub search each, so about 10 + 10 × `PICK_CANDIDATES` calls a day. */
export const PICK_LANGUAGES = ["python", "javascript", "typescript", "go", "rust", "java", "c", "c++", "ruby", "swift"];
/** Results of each search whose root folder is read. */
export const PICK_CANDIDATES = 10;
/** Picks kept, and at most this many per language. */
export const PICK_COUNT = 40;
export const PICK_PER_LANGUAGE = 6;
/** GitHub `size` (KB) a repository must stay under to be searched at all. */
export const PICK_MAX_SIZE = 5000;

export type PickReason = "small" | "tests" | "readme" | "license" | "active";

export type ReadableMeta = {
  /** GitHub's `size`, in KB. */
  size: number;
  stars: number;
  fork: boolean;
  archived: boolean;
  /** ISO time of the last push, or null. */
  pushedAt: string | null;
  license: boolean;
  /** Names at the repository's root, with whether each is a folder. */
  root: readonly { name: string; dir: boolean }[];
};

const TEST_DIRS = new Set(["test", "tests", "spec", "specs", "__tests__"]);

/**
 * How good a first read a repository is, and why; null for forks, archived
 * repositories and anything too big. Smaller scores higher; a README, a
 * licence, a test folder at the root and a push in the last year each add,
 * and stars only break ties.
 */
export function readableScore(meta: ReadableMeta, now: number): { score: number; reasons: PickReason[] } | null {
  if (meta.fork || meta.archived || meta.size >= PICK_MAX_SIZE) return null;
  const reasons: PickReason[] = [];
  let score = meta.size <= 500 ? 3 : meta.size <= 2000 ? 2 : 1;
  if (meta.size <= 2000) reasons.push("small");
  if (meta.root.some((e) => e.dir && TEST_DIRS.has(e.name.toLowerCase()))) {
    score += 2;
    reasons.push("tests");
  }
  if (meta.root.some((e) => !e.dir && /^readme(\.|$)/i.test(e.name))) {
    score += 2;
    reasons.push("readme");
  }
  if (meta.license || meta.root.some((e) => !e.dir && /^(licen[cs]e|copying)(\.|$)/i.test(e.name))) {
    score += 1;
    reasons.push("license");
  }
  const pushed = meta.pushedAt ? Date.parse(meta.pushedAt) : NaN;
  if (!Number.isNaN(pushed) && now - pushed < 365 * 86_400_000) {
    score += 1;
    reasons.push("active");
  }
  score += Math.min(Math.log10(Math.max(meta.stars, 0) + 1), 6) / 10;
  return { score: Math.round(score * 1000) / 1000, reasons };
}

/** The GitHub search for one language's candidates. */
export function pickSearchQuery(language: string): string {
  const lang = /[\s#+]/.test(language) ? `"${language}"` : language;
  return `language:${lang} stars:>200 size:<${PICK_MAX_SIZE} archived:false fork:false`;
}

/** The best picks overall, at most `perLanguage` from any one language. */
export function choosePicks<P extends { score: number; language: string; stars: number }>(
  scored: readonly P[],
  count = PICK_COUNT,
  perLanguage = PICK_PER_LANGUAGE,
): P[] {
  const sorted = [...scored].sort((a, b) => b.score - a.score || b.stars - a.stars);
  const per = new Map<string, number>();
  const out: P[] = [];
  for (const p of sorted) {
    if (out.length >= count) break;
    const n = per.get(p.language) ?? 0;
    if (n >= perLanguage) continue;
    per.set(p.language, n + 1);
    out.push(p);
  }
  return out;
}

/*
 * The repository hub's heat (F39): how many posts quote each file, summed
 * into every folder above it, for the dots in the file tree.
 */

/** Per path, the posts about it: a file's own, a folder's summed from the files under it. */
export function heatByPath(files: readonly { path: string; posts: number }[]): Map<string, number> {
  const heat = new Map<string, number>();
  for (const { path, posts } of files) {
    if (posts <= 0) continue;
    heat.set(path, (heat.get(path) ?? 0) + posts);
    for (const dir of parentDirs(path)) {
      if (dir) heat.set(dir, (heat.get(dir) ?? 0) + posts);
    }
  }
  return heat;
}

/** A dot's strength: 1 for a post or two, 2 from 3, 3 from 10. */
export function heatLevel(posts: number): 0 | 1 | 2 | 3 {
  return posts <= 0 ? 0 : posts >= 10 ? 3 : posts >= 3 ? 2 : 1;
}

/** At most this many snippets go in one request to colour code. */
export const HIGHLIGHT_BATCH = 24;
/** Longer snippets render plain: a post's excerpt is well under this. */
export const HIGHLIGHT_MAX_CHARS = 40_000;

export type HighlightItem = { code: string; lang: string };

/**
 * Reads a request to colour snippets: `{ items: [{ code, lang }] }`.
 * Returns null when it is malformed or too large.
 */
export function parseHighlightBatch(body: unknown): HighlightItem[] | null {
  if (typeof body !== "object" || body === null) return null;
  const items = (body as { items?: unknown }).items;
  if (!Array.isArray(items) || items.length === 0 || items.length > HIGHLIGHT_BATCH) return null;
  const out: HighlightItem[] = [];
  for (const item of items) {
    if (typeof item !== "object" || item === null) return null;
    const { code, lang } = item as { code?: unknown; lang?: unknown };
    if (typeof code !== "string" || code.length > HIGHLIGHT_MAX_CHARS) return null;
    if (typeof lang !== "string" || !/^[a-z0-9#+._-]{0,40}$/i.test(lang)) return null;
    out.push({ code, lang });
  }
  return out;
}

/**
 * What the code field has so far: `owner/repo`, then optionally `@ref`, a
 * `/path`, and `:10-24` (or `#L10-L24`) for lines. A GitHub file link works
 * too. `path` is what was typed after the repository, possibly partial
 * (null before a `/`); `lines` is null until a line number is typed.
 */
export type CodeInput = {
  owner: string;
  repo: string;
  ref: string | null;
  path: string | null;
  /** The chosen lines: none yet, one range, or several (`:4-7,15-19`), sorted and merged. */
  lines: LineRange[];
};

export function parseCodeInput(input: string): CodeInput | null {
  const text = input.trim();
  if (/^https?:\/\//i.test(text)) {
    const blob = parseGitHubBlobUrl(text);
    if (blob) {
      const hash = text.includes("#") ? parseLineHashes(text.slice(text.indexOf("#"))) : null;
      return {
        owner: blob.owner,
        repo: blob.repo,
        ref: blob.ref,
        path: blob.path,
        lines: hash ?? (blob.range ? [blob.range] : []),
      };
    }
    const repo = parseGitHubRepoInput(text);
    return repo ? { ...repo, ref: null, path: null, lines: [] } : null;
  }
  const m =
    /^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)(?:@([^/\s:#]+))?(?:\/([^:#\s]*))?(?:(?::|#)(L?\d+(?:-L?\d+)?(?:,L?\d+(?:-L?\d+)?)*),?)?$/.exec(
      text,
    );
  if (!m || !isValidRepoPart(m[1]!) || !isValidRepoPart(m[2]!)) return null;
  // Each part may or may not start with L; parseLineHashes wants it.
  const lines = m[5] === undefined ? [] : (parseLineHashes(m[5].replace(/(^|,)(?!L)/g, "$1L")) ?? []);
  return { owner: m[1]!, repo: m[2]!, ref: m[3] ?? null, path: m[4] ?? null, lines };
}

/** Writes a code field's value back: `owner/repo@ref/path:10-24`. */
export function formatCodeInput(c: CodeInput): string {
  let s = `${c.owner}/${c.repo}`;
  if (c.ref) s += `@${c.ref}`;
  if (c.path !== null) s += `/${c.path}`;
  if (c.lines.length > 0) {
    s += `:${c.lines.map((r) => (r.start === r.end ? `${r.start}` : `${r.start}-${r.end}`)).join(",")}`;
  }
  return s;
}

// ------------------------------------------------------- original code (F30)

/** Your own code in a post: not from a repository, and labelled so. */
export type OriginalCode = { title: string | null; language: string; code: string };

export const MAX_ORIGINAL_LINES = MAX_POST_LINES;
export const MAX_ORIGINAL_TITLE = 80;
/** The label every rendering of your own code carries. */
export const ORIGINAL_LABEL = "Not from a repository";

/** Languages your own code can be marked as: every language the reader colours, and plain text. */
export const ORIGINAL_LANGUAGES: string[] = [...new Set(["text", ...Object.values(EXTENSION_LANGS)])].sort((a, b) =>
  a === "text" ? -1 : b === "text" ? 1 : a.localeCompare(b),
);

/** Your own code as it is stored: line endings made `\n`, blank lines at either end dropped, the title trimmed. */
export function normalizeOriginal(o: OriginalCode): OriginalCode {
  const code = o.code
    .replace(/\r\n?/g, "\n")
    .replace(/^(?:[ \t]*\n)+/, "")
    .replace(/(?:\n[ \t]*)+$/, "");
  const title = o.title?.trim() || null;
  return { title, language: o.language, code };
}

/** Why your own code can't be posted, or null. */
export function originalProblem(o: OriginalCode): string | null {
  const n = normalizeOriginal(o);
  if (n.code.trim() === "") return "Write some code first.";
  if (!ORIGINAL_LANGUAGES.includes(n.language)) return "Choose a language from the list.";
  if (n.title && n.title.length > MAX_ORIGINAL_TITLE) return `Keep the title under ${MAX_ORIGINAL_TITLE} characters.`;
  if (splitLines(n.code).length > MAX_ORIGINAL_LINES)
    return `Your own code can be at most ${MAX_ORIGINAL_LINES} lines.`;
  if (n.code.length > MAX_POST_CODE_CHARS) return "That's too much code for one post.";
  return null;
}

/** The largest file "Your own" will read: a little over the post code limit, so its own check can explain. */
export const MAX_ORIGINAL_FILE_BYTES = 256 * 1024;

/**
 * Your own code from an uploaded file: its name as the title (shortened to
 * fit), its language from the name (else "text"), and its text. Returns a
 * message instead when the file isn't text. The limits are checked like
 * typed code, by `originalProblem`, so the editor can show what is over.
 */
export function originalFromFile(name: string, text: string): OriginalCode | { error: string } {
  if (text.includes("\u0000")) return { error: "That file isn't text. Choose a code file." };
  const base = name.split(/[\\/]/).pop() ?? name;
  const language = languageFromPath(base);
  return normalizeOriginal({
    title: base.length > MAX_ORIGINAL_TITLE ? `${base.slice(0, MAX_ORIGINAL_TITLE - 1)}…` : base,
    language: ORIGINAL_LANGUAGES.includes(language) ? language : "text",
    code: text,
  });
}
