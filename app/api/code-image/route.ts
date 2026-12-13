import { notFound } from "next/navigation";
import type { NextRequest } from "next/server";
import { getContents, getRepo } from "@/lib/github";
import { highlightSpans } from "@/lib/highlight";
import { renderCodeImage } from "@/lib/og";
import {
  isFullSha,
  isSafeRepoPath,
  isValidRepoPart,
  languageFromPath,
  MAX_SNIPPET_LINES,
  sliceLines,
} from "@/lib/source";

// "Copy as image" (F31) for the reader's selection. The browser sends only
// coordinates at a full commit; the server fetches the lines from a public
// repository and draws them. Commit-addressed files are cached, so a
// picture costs GitHub at most one call per file.
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  const owner = q.get("owner") ?? "";
  const repo = q.get("repo") ?? "";
  const sha = q.get("sha") ?? "";
  const path = q.get("path") ?? "";
  const start = Number(q.get("start"));
  const end = Number(q.get("end") ?? start);
  if (!isValidRepoPart(owner) || !isValidRepoPart(repo) || !isFullSha(sha) || !path || !isSafeRepoPath(path)) {
    notFound();
  }
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end < start) notFound();
  if (end - start + 1 > MAX_SNIPPET_LINES) notFound();
  let text: string | null = null;
  try {
    await getRepo(owner, repo); // refuses private repositories
    const contents = await getContents(owner, repo, sha, path);
    if (contents.kind === "file") text = contents.file.text;
  } catch {
    notFound();
  }
  const code = text === null ? null : sliceLines(text, { start, end });
  if (code === null) notFound();
  const image = await renderCodeImage({
    owner,
    repo,
    path,
    commitSha: sha.toLowerCase(),
    startLine: start,
    endLine: end,
    lines: await highlightSpans(code, languageFromPath(path)),
  });
  // The lines at a commit never change.
  image.headers.set("Cache-Control", "public, max-age=86400, immutable");
  return image;
}
