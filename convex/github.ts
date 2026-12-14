import { ConvexError } from "convex/values";
import { env } from "./_generated/server";
import { compareHeadSpec, hasDotSegment, type ForkRef } from "../lib/source";

/**
 * GitHub calls made from Convex actions: public metadata and changes only.
 * Each uses the person's own token when they have one (`convex/githubTokens.ts`;
 * it carries no repository scope), else the optional server token.
 */

/** A signed-in person's own GitHub token, and how to forget it when GitHub rejects it. */
export type UserToken = { value: string; drop: () => Promise<void> };

const BASE_HEADERS = { Accept: "application/vnd.github+json", "User-Agent": "openhub" };

function rateLimited(res: Response): boolean {
  return (res.status === 403 || res.status === 429) && res.headers.get("x-ratelimit-remaining") === "0";
}

/**
 * Calls the GitHub API with the person's token first. A rejected token is
 * forgotten; a rejected or rate-limited one falls back to the server token.
 */
export async function githubApi(url: string, user: UserToken | null = null): Promise<Response> {
  if (hasDotSegment(url)) throw new Error("Refused a GitHub URL with a dot segment.");
  if (user) {
    const res = await fetch(url, { headers: { ...BASE_HEADERS, Authorization: `Bearer ${user.value}` } });
    if (res.status === 401) await user.drop();
    else if (!rateLimited(res)) return res;
  }
  const server = env.GITHUB_API_TOKEN;
  return fetch(url, { headers: server ? { ...BASE_HEADERS, Authorization: `Bearer ${server}` } : BASE_HEADERS });
}

export async function fetchRepoMeta(
  owner: string,
  repo: string,
  user: UserToken | null = null,
): Promise<{
  owner: string;
  repo: string;
  private: boolean;
  license: string | null;
  topics: string[];
  language: string | null;
} | null> {
  try {
    const res = await githubApi(`https://api.github.com/repos/${owner}/${repo}`, user);
    if (!res.ok) return null;
    const data = (await res.json()) as {
      name: string;
      owner: { login: string };
      private: boolean;
      license: { spdx_id: string | null } | null;
      topics?: string[];
      language?: string | null;
    };
    const spdx = data.license?.spdx_id;
    return {
      owner: data.owner.login,
      repo: data.name,
      private: data.private,
      license: spdx && spdx !== "NOASSERTION" ? spdx : null,
      topics: Array.isArray(data.topics) ? data.topics.filter((t) => typeof t === "string") : [],
      language: typeof data.language === "string" ? data.language : null,
    };
  } catch {
    // Metadata is a nicety; the raw fetch already proved the file is public.
    return null;
  }
}

/**
 * One file's change in a commit (`base` null) or between two commits, from
 * GitHub's commit or compare API. Throws a readable error when the file
 * isn't in the change or has no text diff.
 */
export async function fetchChangedFile(
  owner: string,
  repo: string,
  base: string | null,
  head: string,
  path: string,
  fork: ForkRef | null = null,
  user: UserToken | null = null,
): Promise<{ patch: string; additions: number; deletions: number }> {
  const url = base
    ? `https://api.github.com/repos/${owner}/${repo}/compare/${base}...${compareHeadSpec(repo, head, fork)}`
    : `https://api.github.com/repos/${owner}/${repo}/commits/${head}`;
  let res: Response;
  try {
    res = await githubApi(url, user);
  } catch {
    throw new ConvexError("GitHub couldn't be reached. Try again shortly.");
  }
  if (res.status === 404 || res.status === 422) throw new ConvexError("That change isn't available on GitHub.");
  if (!res.ok) throw new ConvexError("GitHub didn't return the change. Try again shortly.");
  const data = (await res.json()) as {
    files?: { filename: string; additions: number; deletions: number; patch?: string }[];
  };
  const file = data.files?.find((f) => f.filename === path);
  if (!file) throw new ConvexError("That file isn't part of the change.");
  if (typeof file.patch !== "string" || file.patch.length === 0) {
    throw new ConvexError("That file's change can't be shown as text.");
  }
  return { patch: file.patch, additions: file.additions, deletions: file.deletions };
}

/**
 * Whether a repository is still public, and its default branch, for the
 * daily code check (F29). "gone" covers private, deleted and renamed away;
 * "error" means GitHub didn't answer, so the check tries again tomorrow.
 */
export async function fetchRepoState(
  owner: string,
  repo: string,
): Promise<{ state: "public"; defaultBranch: string } | { state: "gone" } | { state: "error" }> {
  let res: Response;
  try {
    res = await githubApi(`https://api.github.com/repos/${owner}/${repo}`);
  } catch {
    return { state: "error" };
  }
  if (res.status === 404 || res.status === 451) return { state: "gone" };
  if (!res.ok) return { state: "error" };
  const data = (await res.json()) as { private?: boolean; default_branch?: string };
  if (data.private !== false) return { state: "gone" };
  return { state: "public", defaultBranch: typeof data.default_branch === "string" ? data.default_branch : "main" };
}

/** A branch's (or tag's) current commit, or null when it no longer exists; throws when GitHub didn't answer. */
export async function fetchBranchHead(owner: string, repo: string, branch: string): Promise<string | null> {
  const res = await githubApi(`https://api.github.com/repos/${owner}/${repo}/commits/${encodeURIComponent(branch)}`);
  if (res.status === 404 || res.status === 422) return null;
  if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
  const data = (await res.json()) as { sha?: string };
  return typeof data.sha === "string" && /^[0-9a-f]{40}$/i.test(data.sha) ? data.sha.toLowerCase() : null;
}
