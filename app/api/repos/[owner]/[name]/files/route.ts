import { getFileList, getRepo, GitHubError, resolveCommit } from "@/lib/github";
import { isFullSha, isValidRepoPart } from "@/lib/source";

/**
 * Every file in a public repository at a commit, for Write's file picker
 * (F18). With no `ref`, the default branch. The browser gets paths only.
 */
export async function GET(request: Request, { params }: { params: Promise<{ owner: string; name: string }> }) {
  const { owner, name } = await params;
  const ref = new URL(request.url).searchParams.get("ref") ?? "";
  if (!isValidRepoPart(owner) || !isValidRepoPart(name) || ref.length > 250) {
    return Response.json({ error: "Invalid request." }, { status: 400 });
  }
  try {
    // getRepo rejects private repositories, so their files never leak.
    const repo = await getRepo(owner, name);
    const sha = await resolveCommit(repo.owner, repo.name, ref || repo.defaultBranch);
    const { paths, truncated } = await getFileList(repo.owner, repo.name, sha);
    return Response.json(
      { owner: repo.owner, repo: repo.name, sha, paths, truncated },
      {
        headers: {
          "Cache-Control": isFullSha(ref)
            ? "public, max-age=31536000, immutable"
            : "public, max-age=60, stale-while-revalidate=300",
        },
      },
    );
  } catch (e) {
    if (e instanceof GitHubError) {
      const status = e.kind === "not_found" ? 404 : e.kind === "rate_limited" ? 429 : 502;
      return Response.json({ error: e.message }, { status });
    }
    return Response.json({ error: "Something went wrong." }, { status: 500 });
  }
}
