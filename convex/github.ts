import { env } from "./_generated/server";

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
