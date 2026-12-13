import { getRefs, getRepo, GitHubError } from "@/lib/github";
import { isValidRepoPart } from "@/lib/source";

/**
 * A public repository's default branch, branches and tags, for Write's
 * Compare suggestions. The browser gets names only.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ owner: string; name: string }> }) {
  const { owner, name } = await params;
  if (!isValidRepoPart(owner) || !isValidRepoPart(name)) {
    return Response.json({ error: "Invalid request." }, { status: 400 });
  }
  try {
    // getRepo rejects private repositories, so their branch names never leak.
    const repo = await getRepo(owner, name);
    const refs = await getRefs(repo.owner, repo.name);
    return Response.json(
      { owner: repo.owner, repo: repo.name, defaultBranch: repo.defaultBranch, ...refs },
      { headers: { "Cache-Control": "public, max-age=60, stale-while-revalidate=300" } },
    );
  } catch (e) {
    if (e instanceof GitHubError) {
      const status = e.kind === "not_found" ? 404 : e.kind === "rate_limited" ? 429 : 502;
      return Response.json({ error: e.message }, { status });
    }
    return Response.json({ error: "Something went wrong." }, { status: 500 });
  }
}
