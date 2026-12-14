import { getContents, getRepo, GitHubError, resolveCommit } from "@/lib/github";
import { isFullSha, isSafeRepoPath, isValidRepoPart, languageFromPath } from "@/lib/source";
import { stepExcerpt } from "@/lib/tours";

const LINE_RE = /^[1-9]\d{0,6}$/;

/**
 * A tour step's lines, for unfolding it on the tour's page
 * (`?path=…&sha=<full sha>&start=…&end=…`; without a range, the file's first
 * lines), and for previewing a pasted link before it is added
 * (`ref=<branch or tag>` instead of `sha`, resolved to its head now). Only
 * from public repositories. The code is coloured by the page through
 * `/api/highlight`.
 */
export async function GET(request: Request, { params }: { params: Promise<{ owner: string; name: string }> }) {
  const { owner, name } = await params;
  const url = new URL(request.url);
  const path = url.searchParams.get("path") ?? "";
  const sha = url.searchParams.get("sha");
  const ref = url.searchParams.get("ref");
  const start = url.searchParams.get("start");
  const end = url.searchParams.get("end");
  const ranged = start !== null || end !== null;
  if (
    !isValidRepoPart(owner) ||
    !isValidRepoPart(name) ||
    !path ||
    !isSafeRepoPath(path) ||
    (sha !== null ? !isFullSha(sha) || ref !== null : ref === null || ref.length > 250) ||
    (ranged && (!LINE_RE.test(start ?? "") || !LINE_RE.test(end ?? "") || Number(start) > Number(end)))
  ) {
    return Response.json({ error: "Invalid request." }, { status: 400 });
  }
  try {
    // getRepo refuses private repositories, including ones that went private after the step was added.
    const repo = await getRepo(owner, name);
    const commitSha = sha ?? (await resolveCommit(repo.owner, repo.name, ref || repo.defaultBranch));
    const contents = await getContents(repo.owner, repo.name, commitSha, path);
    if (contents.kind !== "file") return Response.json({ error: "That's a folder, not a file." }, { status: 400 });
    const { file } = contents;
    if (file.text === null) {
      return Response.json(
        { error: file.reason === "binary" ? "That file isn't text." : "That file is too large to show here." },
        { status: 422 },
      );
    }
    const excerpt = stepExcerpt(file.text, ranged ? { start: Number(start), end: Number(end) } : null);
    if (!excerpt) return Response.json({ error: "Those lines aren't in the file." }, { status: 404 });
    // A commit's lines for an hour, not forever (a repository can go private); a branch moves.
    return Response.json(
      { language: languageFromPath(file.path), commitSha, ...excerpt },
      { headers: { "Cache-Control": sha !== null ? "public, max-age=3600" : "public, max-age=60" } },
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
