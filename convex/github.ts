import { ConvexError } from "convex/values";
import { env } from "./_generated/server";
import { compareHeadSpec, type ForkRef } from "../lib/source";

/**
 * GitHub calls made from Convex actions. Only public metadata, with the
 * optional server token for rate limits; never a user's token.
 */
export async function fetchRepoMeta(
  owner: string,
  repo: string,
): Promise<{
  owner: string;
  repo: string;
  private: boolean;
  license: string | null;
  topics: string[];
  language: string | null;
} | null> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "openhub",
  };
  if (env.GITHUB_API_TOKEN) headers.Authorization = `Bearer ${env.GITHUB_API_TOKEN}`;
  try {
    const res = await fetch(`https://api.github.com/repos/${owner}/${repo}`, { headers });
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
): Promise<{ patch: string; additions: number; deletions: number }> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "openhub",
  };
  if (env.GITHUB_API_TOKEN) headers.Authorization = `Bearer ${env.GITHUB_API_TOKEN}`;
  const url = base
    ? `https://api.github.com/repos/${owner}/${repo}/compare/${base}...${compareHeadSpec(repo, head, fork)}`
    : `https://api.github.com/repos/${owner}/${repo}/commits/${head}`;
  let res: Response;
  try {
    res = await fetch(url, { headers });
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
