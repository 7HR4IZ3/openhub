import { getFileHistory, getRepo, githubErrorResponse as failure } from "@/lib/github";
import { isFullSha, isSafeRepoPath, isValidRepoPart } from "@/lib/source";

/**
 * A public file's commits, newest first, from a full commit SHA back (F44).
 * `?sha=&path=&page=`. Commit-addressed, so the answer can be cached.
 */
export async function GET(request: Request, { params }: { params: Promise<{ owner: string; name: string }> }) {
  const { owner, name } = await params;
  const url = new URL(request.url);
  const sha = url.searchParams.get("sha") ?? "";
  const path = url.searchParams.get("path") ?? "";
  const page = Math.min(50, Math.max(1, Number(url.searchParams.get("page") ?? "1") || 1));
  if (!isValidRepoPart(owner) || !isValidRepoPart(name) || !isFullSha(sha) || !isSafeRepoPath(path)) {
    return Response.json({ error: "Invalid request." }, { status: 400 });
  }
  try {
    // getRepo refuses private repositories.
    const repo = await getRepo(owner, name);
    const history = await getFileHistory(repo.owner, repo.name, sha.toLowerCase(), path, page);
    return Response.json(history, { headers: { "Cache-Control": "public, max-age=3600" } });
  } catch (e) {
    return failure(e);
  }
}
