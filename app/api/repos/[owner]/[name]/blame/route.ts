import { getBlame, getRepo, githubErrorResponse as failure } from "@/lib/github";
import { blameForLines } from "@/lib/history";
import { isFullSha, isSafeRepoPath, isValidRepoPart, MAX_SNIPPET_LINES } from "@/lib/source";

/**
 * Who last changed lines `start`–`end` of a public file at a full commit
 * SHA (F44): the commits, newest first, with the lines each wrote.
 */
export async function GET(request: Request, { params }: { params: Promise<{ owner: string; name: string }> }) {
  const { owner, name } = await params;
  const url = new URL(request.url);
  const sha = url.searchParams.get("sha") ?? "";
  const path = url.searchParams.get("path") ?? "";
  const start = Number(url.searchParams.get("start"));
  const end = Number(url.searchParams.get("end"));
  const lines = Number.isInteger(start) && Number.isInteger(end) && start >= 1 && end >= start;
  if (
    !isValidRepoPart(owner) ||
    !isValidRepoPart(name) ||
    !isFullSha(sha) ||
    !isSafeRepoPath(path) ||
    !lines ||
    end - start + 1 > MAX_SNIPPET_LINES
  ) {
    return Response.json({ error: "Invalid request." }, { status: 400 });
  }
  try {
    const repo = await getRepo(owner, name);
    const ranges = await getBlame(repo.owner, repo.name, sha.toLowerCase(), path);
    return Response.json(
      { commits: blameForLines(ranges, start, end) },
      { headers: { "Cache-Control": "public, max-age=3600" } },
    );
  } catch (e) {
    return failure(e);
  }
}
