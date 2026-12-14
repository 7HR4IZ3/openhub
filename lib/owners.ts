import { compareHeadSpec, compareUrl, isGitHubLogin, isValidLanguage, isValidRepoPart, readerTreeUrl } from "./source";

export { isGitHubLogin };

/*
 * GitHub owner pages (F53): `/repos/<owner>` for any GitHub user or
 * organization. Pure helpers shared by the page and its tests; the GitHub
 * calls are in `lib/github.ts`.
 */

export function ownerUrl(login: string): string {
  return `/repos/${login}`;
}

export type OwnerKind = "User" | "Organization";

export const OWNER_TABS = ["overview", "repositories", "contributions", "activity", "people", "openhub"] as const;
export type OwnerTab = (typeof OWNER_TABS)[number];

const PERSON_TABS: ReadonlySet<OwnerTab> = new Set(["contributions", "activity"]);

/** The tabs an account has: Contributions and Activity for people, People for organizations. */
export function ownerTabs(kind: OwnerKind): OwnerTab[] {
  return OWNER_TABS.filter((t) => (PERSON_TABS.has(t) ? kind === "User" : t === "people" ? kind !== "User" : true));
}

export const OWNER_TAB_LABELS: Record<OwnerTab, string> = {
  overview: "Overview",
  repositories: "Repositories",
  contributions: "Contributions",
  activity: "Activity",
  people: "People",
  openhub: "On OpenHub",
};

export type OwnerRepoSort = "pushed" | "stars" | "name";
export type OwnerRepoType = "all" | "sources" | "forks" | "archived";

export const OWNER_REPO_SORTS: { key: OwnerRepoSort; label: string }[] = [
  { key: "pushed", label: "Last pushed" },
  { key: "stars", label: "Most stars" },
  { key: "name", label: "Name" },
];

export const OWNER_REPO_TYPES: { key: OwnerRepoType; label: string }[] = [
  { key: "all", label: "All" },
  { key: "sources", label: "Sources" },
  { key: "forks", label: "Forks" },
  { key: "archived", label: "Archived" },
];

/** Repositories shown per "Show more". */
export const OWNER_REPO_PAGE = 30;
/** The most "Show more" steps: 300 repositories, past which the finder is the way in. */
export const OWNER_MAX_PAGES = 10;
/** The finder waits for this many characters. */
export const OWNER_FIND_MIN = 3;

export type OwnerParams = {
  tab: OwnerTab | null;
  sort: OwnerRepoSort;
  type: OwnerRepoType;
  /** A GitHub language name as GitHub spells it ("C++"), or null. */
  lang: string | null;
  /** The finder's text, at least `OWNER_FIND_MIN` characters, or null. */
  q: string | null;
  /** How many pages of repositories are shown, 1 to `OWNER_MAX_PAGES`. */
  page: number;
  /** The year of the contribution calendar (6.3), or null for the last year. */
  year: number | null;
};

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Reads the owner page's search parameters, ignoring anything malformed. */
export function parseOwnerParams(params: Record<string, string | string[] | undefined>): OwnerParams {
  const tab = first(params.tab) ?? "";
  const sort = first(params.sort) ?? "";
  const type = first(params.type) ?? "";
  const lang = (first(params.lang) ?? "").trim();
  const q = (first(params.q) ?? "").trim().slice(0, 100);
  const page = Number.parseInt(first(params.page) ?? "", 10);
  const year = Number.parseInt(first(params.year) ?? "", 10);
  return {
    tab: (OWNER_TABS as readonly string[]).includes(tab) ? (tab as OwnerTab) : null,
    sort: OWNER_REPO_SORTS.some((s) => s.key === sort) ? (sort as OwnerRepoSort) : "pushed",
    type: OWNER_REPO_TYPES.some((s) => s.key === type) ? (type as OwnerRepoType) : "all",
    lang: lang && lang.length <= 40 && isValidLanguage(lang.toLowerCase()) ? lang : null,
    q: q.length >= OWNER_FIND_MIN && !/[:"]/.test(q) ? q : null,
    page: Number.isFinite(page) ? Math.min(Math.max(page, 1), OWNER_MAX_PAGES) : 1,
    year: Number.isFinite(year) && year >= 2008 && year <= 9999 ? year : null,
  };
}

/** The search parameters for `p`, leaving out defaults, for links. */
export function ownerParamString(p: Partial<OwnerParams>): string {
  const out = new URLSearchParams();
  if (p.tab) out.set("tab", p.tab);
  if (p.q) out.set("q", p.q);
  if (p.type && p.type !== "all") out.set("type", p.type);
  if (p.lang) out.set("lang", p.lang);
  if (p.sort && p.sort !== "pushed") out.set("sort", p.sort);
  if (p.page && p.page > 1) out.set("page", String(p.page));
  if (p.year) out.set("year", String(p.year));
  const s = out.toString();
  return s ? `?${s}` : "";
}

/**
 * Whether the repository list needs GitHub's search: sorting by stars and
 * finding by name do, since the owner listings only sort by push and name.
 * Language and type filter a listing as it comes.
 */
export function needsSearch(p: Pick<OwnerParams, "sort" | "q">): boolean {
  return p.sort === "stars" || p.q !== null;
}

/** GitHub's search for an owner's repositories with the page's filters. */
export function ownerSearchQuery(login: string, kind: OwnerKind, p: Pick<OwnerParams, "q" | "type" | "lang">): string {
  const parts = [kind === "Organization" ? `org:${login}` : `user:${login}`];
  if (p.q) parts.unshift(`${p.q} in:name`);
  // Search leaves forks out unless asked.
  if (p.type === "all") parts.push("fork:true");
  if (p.type === "forks") parts.push("fork:only");
  if (p.type === "archived") parts.push("archived:true");
  if (p.lang) parts.push(`language:${/[\s#+]/.test(p.lang) ? `"${p.lang}"` : p.lang}`);
  return parts.join(" ");
}

type ListedRepo = { private?: boolean; fork: boolean; archived: boolean; language: string | null };

/** Keeps a listing's public repositories that match the type and language. */
export function filterOwnerRepos<R extends ListedRepo>(repos: R[], p: Pick<OwnerParams, "type" | "lang">): R[] {
  const lang = p.lang?.toLowerCase() ?? null;
  return repos.filter(
    (r) =>
      r.private !== true &&
      (p.type === "all" ||
        (p.type === "sources" && !r.fork) ||
        (p.type === "forks" && r.fork) ||
        (p.type === "archived" && r.archived)) &&
      (lang === null || r.language?.toLowerCase() === lang),
  );
}

/** An owner's languages, most used first, for the language filter. */
export function ownerLanguages(repos: readonly { language: string | null }[], limit = 12): string[] {
  const counts = new Map<string, number>();
  for (const r of repos) if (r.language) counts.set(r.language, (counts.get(r.language) ?? 0) + 1);
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([l]) => l);
}

/** A website as GitHub stores it ("example.com"), as a link, or null if it isn't one. */
export function ownerWebsite(blog: string | null): { href: string; label: string } | null {
  const raw = blog?.trim();
  if (!raw) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (!url.hostname.includes(".")) return null;
    return { href: url.href, label: `${url.host}${url.pathname === "/" ? "" : url.pathname}`.replace(/\/$/, "") };
  } catch {
    return null;
  }
}

/** Where an account keeps its profile README (F53): its own repository, or an organization's `.github`. */
export function profileReadmeLocation(login: string, kind: OwnerKind): { repo: string; path: string; dir: string } {
  return kind === "Organization"
    ? { repo: ".github", path: "profile/README.md", dir: "profile" }
    : { repo: login, path: "README.md", dir: "" };
}

/** The Overview's repositories: what they pinned, or else their most-starred ("Popular repositories"). */
export type Showcase<R = ShowcaseRepoLike> = { title: "Pinned" | "Popular repositories"; repos: R[] };
type ShowcaseRepoLike = { name: string };

/** Pinned when the account pinned anything public; otherwise the popular ones, at most six. */
export function choosePinned<R extends ShowcaseRepoLike>(pinned: R[] | null, popular: R[]): Showcase<R> {
  if (pinned && pinned.length > 0) return { title: "Pinned", repos: pinned.slice(0, 6) };
  return { title: "Popular repositories", repos: popular.slice(0, 6) };
}

/*
 * Contributions (F53 6.3): GitHub's calendar laid out as week columns,
 * Sunday at the top, as on GitHub.
 */

export type ContributionDay = { date: string; count: number; step: 0 | 1 | 2 | 3 | 4 };
export type CalendarLayout = {
  /** Week columns of 7 slots, Sunday first; null pads the first and last weeks. */
  weeks: (ContributionDay | null)[][];
  /** Month labels and the column each starts at. */
  months: { label: string; week: number }[];
  total: number;
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** The weekday (0 = Sunday) of a `YYYY-MM-DD` date, in UTC. */
function weekday(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

const STEPS: Record<string, ContributionDay["step"]> = {
  NONE: 0,
  FIRST_QUARTILE: 1,
  SECOND_QUARTILE: 2,
  THIRD_QUARTILE: 3,
  FOURTH_QUARTILE: 4,
};

/**
 * The colour step of a day: GitHub's own quartile when it gives one,
 * otherwise a quarter of the busiest day each. No contributions is always 0.
 */
export function contributionStep(count: number, level: string | null, max: number): ContributionDay["step"] {
  if (count <= 0) return 0;
  if (level && level in STEPS) return Math.max(1, STEPS[level]!) as ContributionDay["step"];
  if (max <= 0) return 1;
  return Math.min(4, Math.max(1, Math.ceil((count / max) * 4))) as ContributionDay["step"];
}

/**
 * Lays days (in date order, one per date) out in week columns. A month is
 * labelled over the first column whose Sunday is in it; a label too close
 * to the next one (under 3 columns) is dropped, so they never overlap.
 */
export function layoutCalendar(days: ContributionDay[]): CalendarLayout {
  const weeks: (ContributionDay | null)[][] = [];
  let column: (ContributionDay | null)[] = [];
  for (const day of days) {
    const w = weekday(day.date);
    if (column.length === 0 && w > 0 && weeks.length === 0) column = Array(w).fill(null);
    column.push(day);
    if (column.length === 7) {
      weeks.push(column);
      column = [];
    }
  }
  if (column.length > 0) weeks.push([...column, ...Array(7 - column.length).fill(null)]);

  const starts: { label: string; week: number }[] = [];
  let last = -1;
  weeks.forEach((week, i) => {
    const top = week.find((d) => d !== null);
    if (!top) return;
    const month = Number(top.date.slice(5, 7)) - 1;
    if (month !== last) {
      starts.push({ label: MONTHS[month]!, week: i });
      last = month;
    }
  });
  const months = starts.filter((m, i) => i === starts.length - 1 || starts[i + 1]!.week - m.week >= 3);
  return { weeks, months, total: days.reduce((n, d) => n + d.count, 0) };
}

/** The month with the most contributions, for the screen-reader summary; null when there are none. */
export function busiestMonth(days: ContributionDay[]): string | null {
  const counts = new Map<string, number>();
  for (const d of days) counts.set(d.date.slice(0, 7), (counts.get(d.date.slice(0, 7)) ?? 0) + d.count);
  let best: [string, number] | null = null;
  for (const entry of counts) if (entry[1] > 0 && (!best || entry[1] > best[1])) best = entry;
  if (!best) return null;
  return `${MONTH_NAMES[Number(best[0].slice(5, 7)) - 1]} ${best[0].slice(0, 4)}`;
}

/** "4 contributions on Mar 3", as each square's title. */
export function dayLabel(day: ContributionDay): string {
  const month = MONTHS[Number(day.date.slice(5, 7)) - 1];
  const n = day.count === 0 ? "No" : day.count.toLocaleString("en");
  return `${n} ${day.count === 1 ? "contribution" : "contributions"} on ${month} ${Number(day.date.slice(8, 10))}`;
}

/** The GraphQL range for a calendar year, or null for the last year (GitHub's default). */
export function yearRange(year: number | null, now: Date): { from: string; to: string } | null {
  if (year === null) return null;
  const end = year === now.getUTCFullYear() ? now.toISOString() : `${year}-12-31T23:59:59Z`;
  return { from: `${year}-01-01T00:00:00Z`, to: end };
}

/*
 * On OpenHub (F53 6.4): posts and tours about an owner's repositories are
 * read by a range over `repoKey` ("github:<owner>/<repo>", lower case).
 */

/** The most posts read for an owner's On OpenHub tab. */
export const OWNER_SCAN = 500;
/** Newest posts shown there. */
export const OWNER_POSTS = 20;

/**
 * The `repoKey` range of one owner's repositories: from `github:<owner>/`
 * up to `github:<owner>0`, the next character after "/". So `ab` never
 * matches `abc/…` or `ab-c/…`.
 */
export function ownerKeyRange(owner: string): { lo: string; hi: string } {
  const lower = owner.toLowerCase();
  return { lo: `github:${lower}/`, hi: `github:${lower}0` };
}

/*
 * Activity (F53): a person's public GitHub events from the last 90 days,
 * as GitHub keeps them, turned into reader links and grouped by day.
 */

/** Events read per page, and pages at most (GitHub serves 300 events). */
export const ACTIVITY_PAGE = 100;
export const ACTIVITY_PAGES = 3;

/** A public event as `/users/{login}/events/public` returns it; the payload varies by type. */
export type RawOwnerEvent = {
  id: string;
  type: string;
  public?: boolean;
  created_at: string;
  repo: { name: string };
  payload?: unknown;
};

type RepoName = { owner: string; repo: string };

export type OwnerActivity = { id: string; at: string; repo: RepoName; href: string } & (
  | { kind: "push"; branch: string; pushes: number; commits: number | null; message: string | null }
  | { kind: "pr"; action: "opened" | "merged"; number: number; title: string | null }
  | { kind: "release"; tag: string; name: string | null }
  | { kind: "repo"; description: string | null }
);

export type ActivityDay = { day: string; items: OwnerActivity[] };

const NO_COMMIT = /^0+$/;
const SHA = /^[0-9a-f]{40}$/i;

function str(v: unknown): string | null {
  return typeof v === "string" && v.length > 0 ? v : null;
}

function obj(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function parseRepoName(name: string | null): RepoName | null {
  const [owner, repo, ...more] = (name ?? "").split("/");
  return owner && repo && more.length === 0 && isValidRepoPart(owner) && isValidRepoPart(repo) ? { owner, repo } : null;
}

/** A repository in a payload: `full_name`, an `owner/repo` name (the trimmed form), or its API URL. */
function payloadRepo(v: unknown): RepoName | null {
  const r = obj(v);
  if (!r) return null;
  const url = str(r.url)?.match(/\/repos\/([^/]+\/[^/]+)$/)?.[1] ?? null;
  return parseRepoName(str(r.full_name)) ?? parseRepoName(str(r.name)) ?? parseRepoName(url);
}

function firstLine(text: string | null): string | null {
  const line = text?.split("\n", 1)[0]?.trim();
  return line ? line : null;
}

/** One event as an activity item, or null for a kind not shown, a private event or a malformed one. */
export function activityItem(e: RawOwnerEvent): OwnerActivity | null {
  if (e.public === false) return null;
  const repo = parseRepoName(e.repo?.name ?? null);
  const at = str(e.created_at);
  const p = obj(e.payload);
  if (!repo || !at || !p) return null;
  const base = { id: String(e.id), at, repo };

  if (e.type === "PushEvent") {
    const branch = str(p.ref)?.replace(/^refs\/heads\//, "");
    const head = str(p.head);
    if (!branch || !head || !SHA.test(head) || str(p.ref)?.startsWith("refs/tags/")) return null;
    const before = str(p.before);
    const commits = Array.isArray(p.commits) ? p.commits : null;
    const last = obj(commits?.[commits.length - 1]);
    const size = typeof p.size === "number" ? p.size : commits ? commits.length : null;
    return {
      ...base,
      kind: "push",
      branch,
      pushes: 1,
      commits: size,
      message: firstLine(str(last?.message)),
      href: pushHref(repo, before, head),
    };
  }

  if (e.type === "PullRequestEvent") {
    const pr = obj(p.pull_request);
    const number = typeof p.number === "number" ? p.number : typeof pr?.number === "number" ? pr.number : null;
    const merged = p.action === "merged" || (p.action === "closed" && pr?.merged === true);
    const action = p.action === "opened" ? "opened" : merged ? "merged" : null;
    if (!pr || number === null || !action) return null;
    return { ...base, kind: "pr", action, number, title: str(pr.title), href: pullHref(repo, pr) };
  }

  if (e.type === "ReleaseEvent") {
    const release = obj(p.release);
    const tag = str(release?.tag_name);
    if (p.action !== "published" || !tag || release?.draft === true) return null;
    return { ...base, kind: "release", tag, name: str(release?.name), href: readerTreeUrl(repo.owner, repo.repo, tag) };
  }

  if (e.type === "CreateEvent" && p.ref_type === "repository") {
    return { ...base, kind: "repo", description: str(p.description), href: readerTreeUrl(repo.owner, repo.repo) };
  }
  return null;
}

/** A push opens its change in the compare view; a new branch has no "before", so it opens the tree at its head. */
function pushHref(repo: RepoName, before: string | null, head: string): string {
  return before && SHA.test(before) && !NO_COMMIT.test(before)
    ? compareUrl(repo.owner, repo.repo, before, head)
    : readerTreeUrl(repo.owner, repo.repo, head);
}

/** A pull request opens as a comparison of its two ends at full SHAs, a fork's head included. */
function pullHref(repo: RepoName, pr: Record<string, unknown>): string {
  const base = obj(pr.base);
  const head = obj(pr.head);
  const baseSha = str(base?.sha);
  const headSha = str(head?.sha);
  if (!baseSha || !headSha || !SHA.test(baseSha) || !SHA.test(headSha)) return readerTreeUrl(repo.owner, repo.repo);
  const headRepo = payloadRepo(head?.repo);
  const fork =
    headRepo &&
    (headRepo.owner.toLowerCase() !== repo.owner.toLowerCase() ||
      headRepo.repo.toLowerCase() !== repo.repo.toLowerCase())
      ? headRepo
      : null;
  return compareUrl(repo.owner, repo.repo, baseSha, compareHeadSpec(repo.repo, headSha, fork));
}

/**
 * The events as activity, newest first, grouped by UTC day. A day's pushes
 * to one branch become one item spanning them all, from the oldest push's
 * "before" to the newest head.
 */
export function groupActivity(events: readonly RawOwnerEvent[]): ActivityDay[] {
  const sorted = [...events].sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0));
  const days: ActivityDay[] = [];
  const pushes = new Map<string, { item: OwnerActivity & { kind: "push" }; head: string }>();
  const seen = new Set<string>();
  for (const e of sorted) {
    if (seen.has(String(e.id))) continue;
    seen.add(String(e.id));
    const item = activityItem(e);
    if (!item) continue;
    const day = item.at.slice(0, 10);
    let group = days[days.length - 1];
    if (!group || group.day !== day) {
      group = { day, items: [] };
      days.push(group);
    }
    if (item.kind !== "push") {
      group.items.push(item);
      continue;
    }
    const key = `${day}\n${item.repo.owner}/${item.repo.repo}\n${item.branch}`.toLowerCase();
    const earlier = pushes.get(key);
    if (!earlier) {
      const p = obj(e.payload)!;
      pushes.set(key, { item, head: str(p.head)! });
      group.items.push(item);
      continue;
    }
    // An older push to the same branch that day: widen the newer item back to its "before".
    const p = obj(e.payload)!;
    const merged = earlier.item;
    merged.pushes += 1;
    merged.commits = merged.commits !== null && item.commits !== null ? merged.commits + item.commits : null;
    merged.href = pushHref(merged.repo, str(p.before), earlier.head);
  }
  return days;
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** "Today", "Yesterday", a weekday within the week, else "Mar 4" (with the year when it isn't this one). */
export function activityDayLabel(day: string, now: Date): string {
  const today = now.toISOString().slice(0, 10);
  const then = Date.parse(`${day}T00:00:00Z`);
  const ago = Math.round((Date.parse(`${today}T00:00:00Z`) - then) / 86_400_000);
  if (ago === 0) return "Today";
  if (ago === 1) return "Yesterday";
  const date = new Date(then);
  if (ago > 1 && ago < 7) return WEEKDAYS[date.getUTCDay()]!;
  const label = `${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}`;
  return date.getUTCFullYear() === now.getUTCFullYear() ? label : `${label}, ${date.getUTCFullYear()}`;
}

/** The account's GitHub Sponsors page (F55, 8.7). */
export function sponsorsUrl(login: string): string {
  return `https://github.com/sponsors/${encodeURIComponent(login)}`;
}
