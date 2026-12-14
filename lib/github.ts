import "server-only";
import { callWithFallback } from "./github-fallback";
import { dropUserGithubToken, userGithubToken } from "./github-user";
import {
  hasDotSegment,
  compareHeadSpec,
  encodePath,
  isFullSha,
  isSafeRepoPath,
  isValidRepoPart,
  topLanguages,
  type ForkRef,
} from "./source";
import {
  fromGraphBlame,
  fromRestCommit,
  type BlameRange,
  type FileCommit,
  type GraphBlame,
  type RestCommit,
} from "./history";
import {
  ACTIVITY_PAGE,
  ACTIVITY_PAGES,
  choosePinned,
  contributionStep,
  filterOwnerRepos,
  isGitHubLogin,
  needsSearch,
  OWNER_MAX_PAGES,
  OWNER_REPO_PAGE,
  ownerSearchQuery,
  profileReadmeLocation,
  yearRange,
  type ContributionDay,
  type OwnerKind,
  type OwnerParams,
  type RawOwnerEvent,
  type Showcase,
} from "./owners";

/**
 * Server-only adapter for public GitHub data. Calls use GITHUB_API_TOKEN, a
 * server credential that must only grant public read access, or the
 * signed-in person's own token (`lib/github-user.ts`), which has no
 * repository scope: see `callWithFallback` for which. Tokens never leave the
 * server.
 */

// Overridable for GitHub Enterprise or a local fixture server.
const API = (process.env.GITHUB_API_URL ?? "https://api.github.com").replace(/\/$/, "");

export class GitHubError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly kind: "not_found" | "rate_limited" | "too_large" | "upstream",
  ) {
    super(message);
  }
}

type FetchOpts = {
  revalidate: number | false;
  accept?: string;
  userFirst?: boolean;
  /** Only the server token: for pages everyone must see alike, such as an owner's (F53). */
  serverOnly?: boolean;
};

const noUserToken = async () => null;

async function gh(path: string, { revalidate, accept, userFirst, serverOnly }: FetchOpts): Promise<Response> {
  if (hasDotSegment(path)) throw new GitHubError("Not found on GitHub.", 404, "not_found");
  const call = (token: string | null) => {
    const headers: Record<string, string> = {
      Accept: accept ?? "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "openhub",
    };
    if (token) headers.Authorization = `Bearer ${token}`;
    return fetch(`${API}${path}`, {
      headers,
      next: { revalidate },
      ...(revalidate === false ? { cache: "force-cache" as const } : {}),
    });
  };
  const res = await callWithFallback(call, {
    server: process.env.GITHUB_API_TOKEN ?? null,
    user: serverOnly ? noUserToken : userGithubToken,
    dropUser: dropUserGithubToken,
    userFirst: userFirst && !serverOnly,
  });
  if (res.ok) return res;
  if (res.status === 404 || res.status === 451) {
    throw new GitHubError("Not found on GitHub.", res.status, "not_found");
  }
  if ((res.status === 403 || res.status === 429) && res.headers.get("x-ratelimit-remaining") === "0") {
    throw new GitHubError("GitHub's rate limit was reached. Try again in a few minutes.", res.status, "rate_limited");
  }
  if (res.status === 403 && (await res.clone().text()).includes("too large")) {
    throw new GitHubError("This file is too large to show here.", res.status, "too_large");
  }
  throw new GitHubError(`GitHub returned ${res.status}.`, res.status, "upstream");
}

function assertRepo(owner: string, repo: string) {
  if (!isValidRepoPart(owner) || !isValidRepoPart(repo)) {
    throw new GitHubError("Not a valid repository name.", 400, "not_found");
  }
}

// ------------------------------------------------------------------ types

export type RepoSummary = {
  owner: string;
  name: string;
  fullName: string;
  description: string | null;
  stars: number;
  forks: number;
  language: string | null;
  topics: string[];
  license: string | null;
  defaultBranch: string;
  pushedAt: string;
  homepage: string | null;
  ownerAvatar: string;
  archived: boolean;
  fork: boolean;
};

type RawRepo = {
  name: string;
  full_name: string;
  owner: { login: string; avatar_url: string };
  description: string | null;
  stargazers_count: number;
  forks_count: number;
  language: string | null;
  topics?: string[];
  license: { spdx_id: string | null; name: string } | null;
  default_branch: string;
  pushed_at: string;
  homepage: string | null;
  private: boolean;
  archived: boolean;
  fork?: boolean;
};

function toSummary(r: RawRepo): RepoSummary {
  const spdx = r.license?.spdx_id;
  return {
    owner: r.owner.login,
    name: r.name,
    fullName: r.full_name,
    description: r.description,
    stars: r.stargazers_count,
    forks: r.forks_count,
    language: r.language,
    topics: r.topics ?? [],
    license: spdx && spdx !== "NOASSERTION" ? spdx : (r.license?.name ?? null),
    defaultBranch: r.default_branch,
    pushedAt: r.pushed_at,
    homepage: r.homepage || null,
    ownerAvatar: r.owner.avatar_url,
    archived: r.archived,
    fork: r.fork ?? false,
  };
}

export type TreeEntry = {
  name: string;
  path: string;
  type: "dir" | "file" | "symlink" | "submodule";
  size: number;
};

export type FileContent = {
  path: string;
  size: number;
  /** null when the file is binary or too large to show. */
  text: string | null;
  reason: "binary" | "too_large" | null;
};

// ------------------------------------------------------------------ calls

export async function getRepo(owner: string, repo: string): Promise<RepoSummary> {
  assertRepo(owner, repo);
  const res = await gh(`/repos/${owner}/${repo}`, { revalidate: 300 });
  const data = (await res.json()) as RawRepo;
  if (data.private) throw new GitHubError("Not found on GitHub.", 404, "not_found");
  return toSummary(data);
}

/** Resolves a branch, tag or SHA to a full commit SHA. */
export async function resolveCommit(owner: string, repo: string, ref: string): Promise<string> {
  assertRepo(owner, repo);
  if (isFullSha(ref)) return ref.toLowerCase();
  const res = await gh(`/repos/${owner}/${repo}/commits/${encodeURIComponent(ref)}`, {
    revalidate: 60,
    accept: "application/vnd.github.sha",
  });
  const sha = (await res.text()).trim();
  if (!isFullSha(sha)) throw new GitHubError("Couldn't resolve that ref.", 502, "upstream");
  return sha;
}

type RawContent = {
  type: "file" | "dir" | "symlink" | "submodule";
  name: string;
  path: string;
  size: number;
  encoding?: string;
  content?: string;
};

const MAX_TEXT_BYTES = 1_000_000;

/** Lists a directory, or returns a file, at an exact commit. */
export async function getContents(
  owner: string,
  repo: string,
  sha: string,
  path: string,
): Promise<{ kind: "dir"; entries: TreeEntry[] } | { kind: "file"; file: FileContent }> {
  assertRepo(owner, repo);
  if (path && !isSafeRepoPath(path)) throw new GitHubError("Not found on GitHub.", 404, "not_found");
  const suffix = path ? `/${encodePath(path)}` : "";
  // Commit-addressed content never changes, so it can be cached indefinitely.
  const res = await gh(`/repos/${owner}/${repo}/contents${suffix}?ref=${sha}`, { revalidate: false });
  const data = (await res.json()) as RawContent | RawContent[];
  if (Array.isArray(data)) {
    const order = { dir: 0, submodule: 1, symlink: 2, file: 3 } as const;
    const entries = data
      .map((e) => ({ name: e.name, path: e.path, type: e.type, size: e.size }))
      .sort((a, b) => order[a.type] - order[b.type] || a.name.localeCompare(b.name));
    return { kind: "dir", entries };
  }
  if (data.type !== "file") {
    return { kind: "file", file: { path: data.path, size: data.size, text: null, reason: "binary" } };
  }
  if (data.size > MAX_TEXT_BYTES || data.encoding !== "base64" || !data.content) {
    return { kind: "file", file: { path: data.path, size: data.size, text: null, reason: "too_large" } };
  }
  const bytes = Buffer.from(data.content, "base64");
  if (bytes.includes(0)) {
    return { kind: "file", file: { path: data.path, size: data.size, text: null, reason: "binary" } };
  }
  return { kind: "file", file: { path: data.path, size: data.size, text: bytes.toString("utf8"), reason: null } };
}

export async function getReadme(
  owner: string,
  repo: string,
  sha: string,
  dir: string,
): Promise<{ path: string; text: string } | null> {
  assertRepo(owner, repo);
  const suffix = dir ? `/${encodePath(dir)}` : "";
  try {
    const res = await gh(`/repos/${owner}/${repo}/readme${suffix}?ref=${sha}`, { revalidate: false });
    const data = (await res.json()) as RawContent;
    if (!data.content || data.size > MAX_TEXT_BYTES) return null;
    return { path: data.path, text: Buffer.from(data.content, "base64").toString("utf8") };
  } catch (e) {
    if (e instanceof GitHubError && e.kind === "not_found") return null;
    throw e;
  }
}

export async function searchRepos(query: string, sort: "stars" | "updated" | null = null): Promise<RepoSummary[]> {
  const q = query.trim().slice(0, 256);
  if (!q) return [];
  const order = sort ? `&sort=${sort}&order=desc` : "";
  const res = await gh(`/search/repositories?q=${encodeURIComponent(q)}${order}&per_page=20`, {
    revalidate: 600,
    userFirst: true,
  });
  const data = (await res.json()) as { items: RawRepo[] };
  return data.items.filter((r) => !r.private).map(toSummary);
}

/** The most branches or tags listed for suggestions: one page of GitHub's API. */
export const MAX_REFS = 100;

/**
 * A public repository's branches and tags, for suggestions as they're typed.
 * One page of each (`MAX_REFS`); `truncated` says there may be more.
 */
export async function getRefs(
  owner: string,
  repo: string,
): Promise<{ branches: string[]; tags: string[]; truncated: boolean }> {
  assertRepo(owner, repo);
  const list = async (kind: "branches" | "tags") => {
    const res = await gh(`/repos/${owner}/${repo}/${kind}?per_page=${MAX_REFS}`, { revalidate: 60 });
    return ((await res.json()) as { name: string }[]).map((r) => r.name);
  };
  const [branches, tags] = await Promise.all([list("branches"), list("tags")]);
  return { branches, tags, truncated: branches.length >= MAX_REFS || tags.length >= MAX_REFS };
}

/**
 * Repositories whose names match what was typed, most starred first, for
 * suggestions: `name` searches every owner, `owner/name` one owner's.
 */
export async function suggestRepos(input: string, limit = 8): Promise<RepoSummary[]> {
  const typed = input
    .trim()
    .replace(/^https?:\/\/github\.com\//i, "")
    .replace(/\.git$/, "");
  const [first, second] = typed.split("/", 2);
  let q: string;
  if (second !== undefined) {
    if (!isValidRepoPart(first ?? "")) return [];
    q = second ? `${second} in:name user:${first}` : `user:${first}`;
  } else {
    if (!first || first.length < 2) return [];
    q = `${first} in:name`;
  }
  const res = await gh(`/search/repositories?q=${encodeURIComponent(q)}&sort=stars&order=desc&per_page=${limit}`, {
    revalidate: 600,
    userFirst: true,
  });
  const data = (await res.json()) as { items: RawRepo[] };
  return data.items.filter((r) => !r.private).map(toSummary);
}

/**
 * A GitHub account's top languages, from its own public repositories (the
 * 100 pushed most recently), as `l:` tags. Cached for a day; an unknown
 * account or a GitHub failure gives none, since the profile only decorates
 * with them.
 */
export async function getUserLanguages(login: string): Promise<string[]> {
  if (!isValidRepoPart(login)) return [];
  try {
    const res = await gh(`/users/${encodeURIComponent(login)}/repos?type=owner&sort=pushed&per_page=100`, {
      revalidate: 86_400,
    });
    const repos = (await res.json()) as (RawRepo & { fork: boolean })[];
    return topLanguages(repos.filter((r) => !r.private));
  } catch {
    return [];
  }
}

/** Repositories created in the last week, ranked by stars. */
export async function trendingRepos(limit = 10): Promise<RepoSummary[]> {
  const since = new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10);
  const q = encodeURIComponent(`created:>${since} stars:>20`);
  const res = await gh(`/search/repositories?q=${q}&sort=stars&order=desc&per_page=${limit}`, {
    revalidate: 3600,
  });
  const data = (await res.json()) as { items: RawRepo[] };
  return data.items.filter((r) => !r.private).map(toSummary);
}

export type ChangedFile = {
  filename: string;
  additions: number;
  deletions: number;
  /** Null for a binary file or one too large for GitHub to diff. */
  patch: string | null;
};

/**
 * A commit's changed files (`base` null), or those between two commits, at
 * full SHAs. Refuses private repositories like every read here.
 */
export async function getChange(
  owner: string,
  repo: string,
  base: string | null,
  head: string,
  fork: ForkRef | null = null,
): Promise<{
  repo: RepoSummary;
  baseSha: string | null;
  headSha: string;
  fork: ForkRef | null;
  files: ChangedFile[];
}> {
  if (fork && !base) throw new GitHubError("A fork can only be compared with a base.", 400, "not_found");
  // getRepo refuses private repositories, the fork's included.
  const [summary, forkSummary] = await Promise.all([
    getRepo(owner, repo),
    fork ? getRepo(fork.owner, fork.repo) : Promise.resolve(null),
  ]);
  const headRepo = forkSummary ?? summary;
  const [baseSha, headSha] = await Promise.all([
    base ? resolveCommit(owner, repo, base) : Promise.resolve(null),
    resolveCommit(headRepo.owner, headRepo.name, head),
  ]);
  const pinnedFork = forkSummary ? { owner: forkSummary.owner, repo: forkSummary.name } : null;
  const path = baseSha
    ? `/repos/${owner}/${repo}/compare/${baseSha}...${compareHeadSpec(repo, headSha, pinnedFork)}`
    : `/repos/${owner}/${repo}/commits/${headSha}`;
  // Both ends are commits, so the answer never changes.
  const res = await gh(path, { revalidate: false });
  const data = (await res.json()) as {
    files?: { filename: string; additions: number; deletions: number; patch?: string }[];
  };
  return {
    repo: summary,
    baseSha,
    headSha,
    fork: pinnedFork,
    files: (data.files ?? []).map((f) => ({
      filename: f.filename,
      additions: f.additions,
      deletions: f.deletions,
      patch: typeof f.patch === "string" && f.patch.length > 0 ? f.patch : null,
    })),
  };
}

/** The file picker lists at most this many files (F18). */
export const MAX_TREE_FILES = 20_000;

/**
 * Every file in a repository at a commit, from the git trees API
 * (recursive). Commit-addressed, so cached indefinitely. `truncated` when
 * GitHub or this cap cut the list.
 */
export async function getFileList(
  owner: string,
  repo: string,
  sha: string,
): Promise<{ paths: string[]; truncated: boolean }> {
  assertRepo(owner, repo);
  if (!isFullSha(sha)) throw new GitHubError("Not found on GitHub.", 404, "not_found");
  const res = await gh(`/repos/${owner}/${repo}/git/trees/${sha}?recursive=1`, { revalidate: false });
  const data = (await res.json()) as { tree?: { path: string; type: string }[]; truncated?: boolean };
  const paths = (data.tree ?? []).filter((e) => e.type === "blob").map((e) => e.path);
  return { paths: paths.slice(0, MAX_TREE_FILES), truncated: !!data.truncated || paths.length > MAX_TREE_FILES };
}

// ------------------------------------------------------------ history (F44)

/** Commits per page of a file's history. */
export const HISTORY_PAGE = 30;

/** A file's commits, newest first, from `sha` back. Commit-addressed, so cached indefinitely. */
export async function getFileHistory(
  owner: string,
  repo: string,
  sha: string,
  path: string,
  page = 1,
): Promise<{ commits: FileCommit[]; more: boolean }> {
  assertRepo(owner, repo);
  if (!isFullSha(sha) || !isSafeRepoPath(path)) throw new GitHubError("Not found on GitHub.", 404, "not_found");
  const q = new URLSearchParams({ sha, path, per_page: String(HISTORY_PAGE), page: String(Math.max(1, page)) });
  const res = await gh(`/repos/${owner}/${repo}/commits?${q}`, { revalidate: false });
  const data = (await res.json()) as RestCommit[];
  return { commits: data.map(fromRestCommit), more: data.length === HISTORY_PAGE };
}

/**
 * Who last changed each line of a file at `sha`, from GitHub's GraphQL
 * `blame`. GraphQL needs a token: the server's, or the person's own.
 */
export async function getBlame(owner: string, repo: string, sha: string, path: string): Promise<BlameRange[]> {
  assertRepo(owner, repo);
  if (!isFullSha(sha) || !isSafeRepoPath(path)) throw new GitHubError("Not found on GitHub.", 404, "not_found");
  const query = `query($owner: String!, $repo: String!, $sha: GitObjectID!, $path: String!) {
    repository(owner: $owner, name: $repo) {
      isPrivate
      object(oid: $sha) {
        ... on Commit {
          blame(path: $path) {
            ranges {
              startingLine
              endingLine
              commit {
                oid
                messageHeadline
                committedDate
                author { name user { login avatarUrl } }
              }
            }
          }
        }
      }
    }
  }`;
  const body = JSON.stringify({ query, variables: { owner, repo, sha, path } });
  const call = (token: string | null) => {
    const headers: Record<string, string> = { "Content-Type": "application/json", "User-Agent": "openhub" };
    if (token) headers.Authorization = `Bearer ${token}`;
    // A commit's blame never changes; the cache keys on the body and token.
    return fetch(`${API}/graphql`, { method: "POST", headers, body, cache: "force-cache" });
  };
  const res = await callWithFallback(call, {
    server: process.env.GITHUB_API_TOKEN ?? null,
    user: userGithubToken,
    dropUser: dropUserGithubToken,
  });
  if (res.status === 401) throw new GitHubError("Blame needs a GitHub token on the server.", 401, "upstream");
  if (!res.ok) throw new GitHubError(`GitHub returned ${res.status}.`, res.status, "upstream");
  const data = (await res.json()) as GraphBlame;
  const repository = data.data?.repository;
  if (!repository || repository.isPrivate || !repository.object?.blame) {
    throw new GitHubError("Not found on GitHub.", 404, "not_found");
  }
  return fromGraphBlame(repository.object.blame.ranges);
}

/** A route handler's JSON answer for a failed GitHub call. */
export function githubErrorResponse(e: unknown): Response {
  if (e instanceof GitHubError) {
    const status = e.kind === "not_found" ? 404 : e.kind === "rate_limited" ? 429 : 502;
    return Response.json({ error: e.message }, { status });
  }
  return Response.json({ error: "Something went wrong." }, { status: 500 });
}

// ------------------------------------------------------------------ owners (F53)

export type GitHubOwner = {
  login: string;
  kind: OwnerKind;
  name: string | null;
  avatarUrl: string;
  bio: string | null;
  company: string | null;
  location: string | null;
  blog: string | null;
  /** People only. */
  followers: number | null;
  following: number | null;
  publicRepos: number;
  createdAt: string;
};

type RawOwner = {
  login: string;
  type: string;
  name: string | null;
  avatar_url: string;
  bio?: string | null;
  description?: string | null;
  company: string | null;
  location: string | null;
  blog: string | null;
  followers: number;
  following: number;
  public_repos: number;
  created_at: string;
};

/**
 * A GitHub user or organization as everyone sees it: always the server
 * token, never the viewer's, which could see more of its own account.
 * An organization's description comes from its own endpoint.
 */
export async function getOwner(login: string): Promise<GitHubOwner> {
  if (!isGitHubLogin(login)) throw new GitHubError("Not found on GitHub.", 404, "not_found");
  const res = await gh(`/users/${login}`, { revalidate: 3600, serverOnly: true });
  let data = (await res.json()) as RawOwner;
  const kind: OwnerKind = data.type === "Organization" ? "Organization" : "User";
  if (kind === "Organization") {
    const org = await gh(`/orgs/${data.login}`, { revalidate: 3600, serverOnly: true })
      .then((r) => r.json() as Promise<RawOwner>)
      .catch(() => null);
    if (org) data = { ...data, ...org, type: data.type };
  }
  return {
    login: data.login,
    kind,
    name: data.name || null,
    avatarUrl: data.avatar_url,
    bio: (kind === "Organization" ? data.description : data.bio) || null,
    company: data.company || null,
    location: data.location || null,
    blog: data.blog || null,
    followers: kind === "User" ? data.followers : null,
    following: kind === "User" ? data.following : null,
    publicRepos: data.public_repos,
    createdAt: data.created_at,
  };
}

/** The most repositories GitHub lists in one call. */
const LIST_PAGE = 100;

/**
 * One page of 100 of an owner's public repositories, by last push or name,
 * from the owner listing (cached for an hour). `more` says another page exists.
 */
export async function listOwnerRepos(
  owner: Pick<GitHubOwner, "login" | "kind">,
  sort: "pushed" | "name",
  page: number,
): Promise<{ repos: RepoSummary[]; more: boolean }> {
  const order = sort === "name" ? "sort=full_name&direction=asc" : "sort=pushed&direction=desc";
  const path =
    owner.kind === "Organization"
      ? `/orgs/${owner.login}/repos?type=public&${order}`
      : `/users/${owner.login}/repos?type=owner&${order}`;
  const res = await gh(`${path}&per_page=${LIST_PAGE}&page=${page}`, { revalidate: 3600, serverOnly: true });
  const data = (await res.json()) as RawRepo[];
  return { repos: data.filter((r) => !r.private).map(toSummary), more: data.length === LIST_PAGE };
}

/**
 * Up to `pages` pages of an owner's repositories with the page's filters:
 * a listing filtered as it comes, or GitHub's search when the sort or the
 * finder needs it (`needsSearch`).
 */
export async function ownerRepos(
  owner: Pick<GitHubOwner, "login" | "kind">,
  p: Pick<OwnerParams, "sort" | "type" | "lang" | "q" | "page">,
): Promise<{ repos: RepoSummary[]; more: boolean }> {
  const want = OWNER_REPO_PAGE * p.page;
  if (needsSearch(p)) {
    const q = encodeURIComponent(ownerSearchQuery(owner.login, owner.kind, p));
    const order = p.sort === "stars" ? "&sort=stars&order=desc" : "";
    const res = await gh(`/search/repositories?q=${q}${order}&per_page=${Math.min(want, LIST_PAGE)}`, {
      revalidate: 3600,
      serverOnly: true,
    });
    let data = (await res.json()) as { total_count: number; items: RawRepo[] };
    if (want > LIST_PAGE) {
      const rest = await Promise.all(
        Array.from({ length: Math.ceil(want / LIST_PAGE) - 1 }, (_, i) =>
          gh(`/search/repositories?q=${q}${order}&per_page=${LIST_PAGE}&page=${i + 2}`, {
            revalidate: 3600,
            serverOnly: true,
          }).then((r) => r.json() as Promise<{ items: RawRepo[] }>),
        ),
      );
      data = { ...data, items: [...data.items, ...rest.flatMap((r) => r.items)] };
    }
    const repos = data.items.filter((r) => !r.private).map(toSummary);
    return { repos: repos.slice(0, want), more: Math.min(data.total_count, 1000) > want };
  }
  const shown: RepoSummary[] = [];
  for (let page = 1; page <= Math.ceil((OWNER_REPO_PAGE * OWNER_MAX_PAGES) / LIST_PAGE) + 1; page++) {
    const { repos, more } = await listOwnerRepos(owner, p.sort === "name" ? "name" : "pushed", page);
    shown.push(...filterOwnerRepos(repos, p));
    if (shown.length > want) return { repos: shown.slice(0, want), more: true };
    if (!more) return { repos: shown, more: false };
  }
  return { repos: shown.slice(0, want), more: false };
}

/**
 * A GraphQL query with the server token only, cached for `revalidate`
 * seconds. GraphQL refuses anonymous calls, so without `GITHUB_API_TOKEN`
 * this answers null and the caller falls back (F53).
 */
async function ownerGraph<T>(query: string, variables: Record<string, unknown>, revalidate: number): Promise<T | null> {
  const token = process.env.GITHUB_API_TOKEN;
  if (!token) return null;
  const res = await fetch(`${API}/graphql`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "User-Agent": "openhub", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ query, variables }),
    cache: "force-cache",
    next: { revalidate },
  });
  if (res.status === 401) return null;
  if (!res.ok) throw new GitHubError(`GitHub returned ${res.status}.`, res.status, "upstream");
  const body = (await res.json()) as { data?: T | null };
  return body.data ?? null;
}

const SPONSORS_QUERY = `query($login: String!) {
  repositoryOwner(login: $login) {
    ... on Sponsorable { hasSponsorsListing }
  }
}`;

/**
 * Whether the account has a public GitHub Sponsors page (F55, 8.7), from
 * GraphQL with the server token, cached for a day. False without a server
 * token or when GitHub doesn't answer: the link is a courtesy, never a guess.
 */
export async function hasSponsors(login: string): Promise<boolean> {
  if (!isGitHubLogin(login)) return false;
  const data = await ownerGraph<{ repositoryOwner: { hasSponsorsListing?: boolean } | null }>(
    SPONSORS_QUERY,
    { login },
    86_400,
  ).catch(() => null);
  return data?.repositoryOwner?.hasSponsorsListing === true;
}

/** A profile README, rendered like a repository's (F53). */
export type ProfileReadme = { repo: string; path: string; ref: string; dir: string; text: string };

/**
 * The account's profile README: `<login>/<login>/README.md` for a person,
 * `<org>/.github/profile/README.md` for an organization, on the default
 * branch, only when that repository is public. Null when there is none.
 */
export async function getProfileReadme(owner: Pick<GitHubOwner, "login" | "kind">): Promise<ProfileReadme | null> {
  const where = profileReadmeLocation(owner.login, owner.kind);
  try {
    const meta = await gh(`/repos/${owner.login}/${where.repo}`, { revalidate: 21_600, serverOnly: true });
    const repo = (await meta.json()) as RawRepo;
    if (repo.private) return null;
    const res = await gh(
      `/repos/${owner.login}/${where.repo}/contents/${encodePath(where.path)}?ref=${encodeURIComponent(repo.default_branch)}`,
      { revalidate: 21_600, serverOnly: true },
    );
    const data = (await res.json()) as RawContent;
    if (data.type !== "file" || !data.content || data.size > MAX_TEXT_BYTES) return null;
    return {
      repo: repo.name,
      path: where.path,
      ref: repo.default_branch,
      dir: where.dir,
      text: Buffer.from(data.content, "base64").toString("utf8"),
    };
  } catch (e) {
    if (e instanceof GitHubError && e.kind === "not_found") return null;
    throw e;
  }
}

type GraphRepo = {
  name: string;
  owner: { login: string; avatarUrl: string };
  description: string | null;
  stargazerCount: number;
  forkCount: number;
  primaryLanguage: { name: string; color: string | null } | null;
  isPrivate: boolean;
  isArchived: boolean;
  isFork: boolean;
  pushedAt: string | null;
  licenseInfo: { spdxId: string | null; name: string } | null;
  defaultBranchRef: { name: string } | null;
};

/** A pinned or popular repository, with GitHub's colour for its language when known. */
export type ShowcaseRepo = RepoSummary & { languageColor: string | null };

function fromGraphRepo(r: GraphRepo): ShowcaseRepo {
  const spdx = r.licenseInfo?.spdxId;
  return {
    owner: r.owner.login,
    name: r.name,
    fullName: `${r.owner.login}/${r.name}`,
    description: r.description,
    stars: r.stargazerCount,
    forks: r.forkCount,
    language: r.primaryLanguage?.name ?? null,
    languageColor: r.primaryLanguage?.color ?? null,
    topics: [],
    license: spdx && spdx !== "NOASSERTION" ? spdx : (r.licenseInfo?.name ?? null),
    defaultBranch: r.defaultBranchRef?.name ?? "main",
    pushedAt: r.pushedAt ?? "",
    homepage: null,
    ownerAvatar: r.owner.avatarUrl,
    archived: r.isArchived,
    fork: r.isFork,
  };
}

const PINNED_QUERY = `query($login: String!) {
  repositoryOwner(login: $login) {
    ... on ProfileOwner {
      pinnedItems(first: 6, types: REPOSITORY) {
        nodes {
          ... on Repository {
            name
            owner { login avatarUrl }
            description
            stargazerCount
            forkCount
            primaryLanguage { name color }
            isPrivate
            isArchived
            isFork
            pushedAt
            licenseInfo { spdxId name }
            defaultBranchRef { name }
          }
        }
      }
    }
  }
}`;

/**
 * What the account pinned (up to 6 public repositories, from GraphQL), or
 * else its six most-starred public repositories (search), labelled as
 * GitHub does. GraphQL needs the server token; without it, or with nothing
 * pinned, the popular ones show.
 */
export async function getShowcase(owner: Pick<GitHubOwner, "login" | "kind">): Promise<Showcase<ShowcaseRepo>> {
  const data = await ownerGraph<{ repositoryOwner: { pinnedItems?: { nodes: (GraphRepo | null)[] } } | null }>(
    PINNED_QUERY,
    { login: owner.login },
    21_600,
  ).catch(() => null);
  const pinned = data?.repositoryOwner?.pinnedItems
    ? data.repositoryOwner.pinnedItems.nodes
        .filter((n): n is GraphRepo => n !== null && typeof n.name === "string" && !n.isPrivate)
        .map(fromGraphRepo)
    : null;
  if (pinned && pinned.length > 0) return choosePinned(pinned, []);
  const q = encodeURIComponent(ownerSearchQuery(owner.login, owner.kind, { q: null, type: "sources", lang: null }));
  const popular = await gh(`/search/repositories?q=${q}&sort=stars&order=desc&per_page=6`, {
    revalidate: 21_600,
    serverOnly: true,
  })
    .then((r) => r.json() as Promise<{ items: RawRepo[] }>)
    .then((d) => d.items.filter((r) => !r.private).map((r) => ({ ...toSummary(r), languageColor: null })))
    .catch(() => []);
  return choosePinned(pinned, popular);
}

const CONTRIBUTIONS_QUERY = `query($login: String!, $from: DateTime, $to: DateTime) {
  user(login: $login) {
    contributionsCollection(from: $from, to: $to) {
      contributionYears
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date contributionCount contributionLevel } }
      }
      commitContributionsByRepository(maxRepositories: 5) {
        repository {
          name
          owner { login }
          isPrivate
          description
          primaryLanguage { name color }
        }
        contributions { totalCount }
      }
    }
  }
}`;

type RawContributions = {
  user: {
    contributionsCollection: {
      contributionYears: number[];
      contributionCalendar: {
        totalContributions: number;
        weeks: { contributionDays: { date: string; contributionCount: number; contributionLevel: string }[] }[];
      };
      commitContributionsByRepository: {
        repository: {
          name: string;
          owner: { login: string };
          isPrivate: boolean;
          description: string | null;
          primaryLanguage: { name: string; color: string | null } | null;
        };
        contributions: { totalCount: number };
      }[];
    };
  } | null;
};

export type Contributions = {
  days: ContributionDay[];
  /** GitHub's total, which counts private contributions only when the person chose to show them. */
  total: number;
  years: number[];
  /** The public repositories they committed to most that year. */
  topRepos: {
    owner: string;
    name: string;
    description: string | null;
    language: string | null;
    languageColor: string | null;
    commits: number;
  }[];
};

/**
 * A person's contribution calendar for the last year or one calendar year
 * (GraphQL, server token only, cached 6 hours). Null without a server token
 * or for an account GitHub doesn't return as a user.
 */
export async function getContributions(login: string, year: number | null): Promise<Contributions | null> {
  if (!isGitHubLogin(login)) return null;
  const range = yearRange(year, new Date());
  const data = await ownerGraph<RawContributions>(CONTRIBUTIONS_QUERY, { login, ...(range ?? {}) }, 21_600);
  const c = data?.user?.contributionsCollection;
  if (!c) return null;
  const raw = c.contributionCalendar.weeks.flatMap((w) => w.contributionDays);
  const max = Math.max(0, ...raw.map((d) => d.contributionCount));
  return {
    days: raw.map((d) => ({
      date: d.date,
      count: d.contributionCount,
      step: contributionStep(d.contributionCount, d.contributionLevel, max),
    })),
    total: c.contributionCalendar.totalContributions,
    years: c.contributionYears,
    topRepos: c.commitContributionsByRepository
      .filter((r) => !r.repository.isPrivate)
      .map((r) => ({
        owner: r.repository.owner.login,
        name: r.repository.name,
        description: r.repository.description,
        language: r.repository.primaryLanguage?.name ?? null,
        languageColor: r.repository.primaryLanguage?.color ?? null,
        commits: r.contributions.totalCount,
      })),
  };
}

/** People shown per "Show more" on an organization's People tab. */
export const MEMBERS_PAGE = 30;

/**
 * An organization's public members, `MEMBERS_PAGE` at a time up to `pages`
 * pages (cached an hour, server token only). GitHub never lists private
 * members here, whoever asks.
 */
export async function getPublicMembers(
  org: string,
  pages: number,
): Promise<{ members: { login: string; avatarUrl: string }[]; more: boolean }> {
  if (!isGitHubLogin(org)) throw new GitHubError("Not found on GitHub.", 404, "not_found");
  const lists = await Promise.all(
    Array.from({ length: pages }, (_, i) =>
      gh(`/orgs/${org}/public_members?per_page=${MEMBERS_PAGE}&page=${i + 1}`, {
        revalidate: 3600,
        serverOnly: true,
      }).then((r) => r.json() as Promise<{ login: string; avatar_url: string }[]>),
    ),
  );
  const members = lists.flat().map((m) => ({ login: m.login, avatarUrl: m.avatar_url }));
  return { members, more: (lists.at(-1)?.length ?? 0) === MEMBERS_PAGE };
}

/**
 * A person's public events, newest first: GitHub keeps 90 days and at most
 * 300. Read with the server's token only, so a viewer's own token never
 * adds anything; events GitHub marks private are dropped all the same.
 */
export async function getOwnerEvents(login: string): Promise<RawOwnerEvent[]> {
  if (!isGitHubLogin(login)) throw new GitHubError("Not found on GitHub.", 404, "not_found");
  const events: RawOwnerEvent[] = [];
  for (let page = 1; page <= ACTIVITY_PAGES; page++) {
    let batch: RawOwnerEvent[];
    try {
      const res = await gh(`/users/${login}/events/public?per_page=${ACTIVITY_PAGE}&page=${page}`, {
        revalidate: 1800,
        serverOnly: true,
      });
      batch = (await res.json()) as RawOwnerEvent[];
    } catch (e) {
      // A later page past what GitHub keeps fails; what was read stands.
      if (page === 1) throw e;
      break;
    }
    if (!Array.isArray(batch)) break;
    events.push(...batch.filter((e) => e.public !== false));
    if (batch.length < ACTIVITY_PAGE) break;
  }
  return events;
}
