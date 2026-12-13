import { getContents, getRepo, GitHubError, resolveCommit } from "@/lib/github";
import { isFullSha, isSafeRepoPath, isValidRepoPart, languageFromPath } from "@/lib/source";

/** Files longer than this show their first lines only in the code field. */
const PREVIEW_LINES = 3000;

/**
 * One file of a public repository, for the composer's code field: its text
 * at a commit (`?path=…&ref=…`, the default branch without `ref`), so lines
 * can be chosen. Publishing still sends only coordinates; the server
 * fetches the code again then.
 */
export async function GET(request: Request, { params }: { params: Promise<{ owner: string; name: string }> }) {
  const { owner, name } = await params;
  const url = new URL(request.url);
  const path = url.searchParams.get("path") ?? "";
  const ref = url.searchParams.get("ref") ?? "";
  if (!isValidRepoPart(owner) || !isValidRepoPart(name) || !isSafeRepoPath(path) || ref.length > 250) {
    return Response.json({ error: "Invalid request." }, { status: 400 });
  }
  try {
    // getRepo rejects private repositories, so their code never leaks.
    const repo = await getRepo(owner, name);
    const shownRef = ref || repo.defaultBranch;
    const sha = await resolveCommit(repo.owner, repo.name, shownRef);
    const contents = await getContents(repo.owner, repo.name, sha, path);
    if (contents.kind !== "file") return Response.json({ error: "That's a folder, not a file." }, { status: 400 });
    const { file } = contents;
    if (file.text === null) {
      return Response.json(
        { error: file.reason === "binary" ? "That file isn't text." : "That file is too large to quote." },
        { status: 422 },
      );
    }
    const lines = file.text.replace(/\r\n?/g, "\n").replace(/\n$/, "").split("\n");
    return Response.json(
      {
        owner: repo.owner,
        repo: repo.name,
        commitSha: sha,
        ref: isFullSha(shownRef) ? null : shownRef,
        path: file.path,
        language: languageFromPath(file.path),
        license: repo.license,
        lineCount: lines.length,
        text: lines.slice(0, PREVIEW_LINES).join("\n"),
      },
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
      return Response.json(
        { error: e.message },
        { status: e.kind === "not_found" ? 404 : e.kind === "rate_limited" ? 429 : 502 },
      );
    }
    return Response.json({ error: "Something went wrong." }, { status: 500 });
  }
}
