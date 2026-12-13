import { fetchQuery } from "convex/nextjs";
import { notFound } from "next/navigation";
import type { NextRequest } from "next/server";
import { api } from "@/convex/_generated/api";
import { highlightSpans } from "@/lib/highlight";
import { withGaps } from "@/lib/code-image";
import { renderCodeImage } from "@/lib/og";
import { rangesOf } from "@/lib/source";

// "Copy as image" (F31) for a post's nth excerpt. Read as a signed-out
// visitor, so a held, removed or hidden post never becomes a picture.
export const dynamic = "force-dynamic";

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string; n: string }> }) {
  const { id, n } = await params;
  const index = Number(n);
  if (!Number.isInteger(index) || index < 0) notFound();
  const post = await fetchQuery(api.posts.get, { postId: id }).catch(() => null);
  if (!post || post.removed || post.held || !post.author) notFound();
  const source = post.sources[index];
  if (!source) notFound();
  const ranges = rangesOf(source);
  // Several ranges: their lines in order, a gap row between them.
  const { lines, numbers } = withGaps(await highlightSpans(source.code, source.language), ranges, []);
  return renderCodeImage({
    owner: source.owner,
    repo: source.repo,
    path: source.path,
    commitSha: source.commitSha,
    startLine: source.startLine,
    endLine: source.endLine,
    lines,
    numbers,
    label:
      ranges.length > 1
        ? `L${ranges.map((r) => (r.start === r.end ? r.start : `${r.start}–${r.end}`)).join(", ")}`
        : undefined,
  });
}
