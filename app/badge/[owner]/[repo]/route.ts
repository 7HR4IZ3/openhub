import { fetchQuery } from "convex/nextjs";
import { api } from "@/convex/_generated/api";
import { badgeSvg, type BadgeState } from "@/lib/badge";
import { getRepo, GitHubError } from "@/lib/github";
import { isValidRepoPart, repoKey } from "@/lib/source";

// Built on request; the Cache-Control below lets GitHub's image proxy keep it for an hour.
export const dynamic = "force-dynamic";

const HOUR = 60 * 60;

function svg(state: BadgeState, maxAge: number): Response {
  return new Response(badgeSvg(state), {
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": `public, max-age=${maxAge}, s-maxage=${maxAge}`,
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

/**
 * The "Discuss on OpenHub" badge for a README (F55, 8.3): the number of
 * posts about a repository, or "discuss" before there are any. Only public
 * repositories have posts; one without asks GitHub whether it is public,
 * and anything else is "not found", so the badge tells nobody more than
 * GitHub would.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ owner: string; repo: string }> }) {
  const p = await params;
  const owner = decodeURIComponent(p.owner);
  const repo = decodeURIComponent(p.repo).replace(/\.svg$/i, "");
  if (!isValidRepoPart(owner) || !isValidRepoPart(repo)) return svg({ kind: "not_found" }, HOUR);
  let posts = 0;
  try {
    const counts = await fetchQuery(api.repos.discussed, { repoKeys: [repoKey(owner, repo)] });
    posts = counts[0]?.posts ?? 0;
  } catch {
    // Convex unreachable: say "discuss" for a few minutes rather than nothing.
    return svg({ kind: "posts", posts: 0 }, 300);
  }
  if (posts > 0) return svg({ kind: "posts", posts }, HOUR);
  try {
    await getRepo(owner, repo);
    return svg({ kind: "posts", posts: 0 }, HOUR);
  } catch (e) {
    if (e instanceof GitHubError && e.kind === "not_found") return svg({ kind: "not_found" }, HOUR);
    return svg({ kind: "posts", posts: 0 }, 300);
  }
}
