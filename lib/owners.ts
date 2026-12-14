import { isGitHubLogin, isValidLanguage } from "./source";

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

export const OWNER_TABS = ["overview", "repositories", "contributions", "people", "openhub"] as const;
export type OwnerTab = (typeof OWNER_TABS)[number];

/** The tabs an account has: Contributions for people, People for organizations. */
export function ownerTabs(kind: OwnerKind): OwnerTab[] {
  return OWNER_TABS.filter((t) => (t === "contributions" ? kind === "User" : t === "people" ? kind !== "User" : true));
}

export const OWNER_TAB_LABELS: Record<OwnerTab, string> = {
  overview: "Overview",
  repositories: "Repositories",
  contributions: "Contributions",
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
