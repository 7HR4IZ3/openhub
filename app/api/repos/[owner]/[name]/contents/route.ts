import { getContents, getRepo, GitHubError, resolveCommit } from "@/lib/github";
import { isFullSha, isSafeRepoPath, isValidRepoPart } from "@/lib/source";

/**
 * Directory listings for the reader's file tree. GitHub is only ever called
 * from the server; the browser gets names, paths, types and sizes.
 */
export async function GET(request: Request, { params }: { params: Promise<{ owner: string; name: string }> }) {
  const { owner, name } = await params;
  const url = new URL(request.url);
  const ref = url.searchParams.get("ref") ?? "";
  const path = url.searchParams.get("path") ?? "";

  if (!isValidRepoPart(owner) || !isValidRepoPart(name) || !ref || ref.length > 250 || (path && !isSafeRepoPath(path))) {
    return Response.json({ error: "Invalid request." }, { status: 400 });
  }

  try {
    // getRepo rejects private repositories, so their structure never leaks.
    await getRepo(owner, name);
    const sha = await resolveCommit(owner, name, ref);
    const res = await getContents(owner, name, sha, path);
    if (res.kind !== "dir") return Response.json({ error: "Not a folder." }, { status: 400 });
    return Response.json(
      { sha, entries: res.entries },
      {
        headers: {
          // A SHA never changes; a branch moves, so cache it briefly.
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
