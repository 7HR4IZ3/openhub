import { fetchQuery } from "convex/nextjs";
import type { NextRequest } from "next/server";
import { api } from "@/convex/_generated/api";
import { EMBED_HEADERS, embedPostHtml, embedUnavailableHtml } from "@/lib/embed";
import { highlightFile } from "@/lib/highlight";

// Embeds (F32): a post that any site may frame. Read as a signed-out
// visitor, so held, removed and hidden posts, and suspended authors' posts,
// show as unavailable. This route's own CSP allows framing; next.config
// stops every other page from being framed.
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const origin = request.nextUrl.origin;
  const t = request.nextUrl.searchParams.get("theme");
  const theme = t === "light" || t === "dark" ? t : null;
  const post = await fetchQuery(api.posts.get, { postId: id }).catch(() => null);
  if (!post || post.removed || post.held || !post.author) {
    return new Response(embedUnavailableHtml(origin, theme), { status: 404, headers: EMBED_HEADERS });
  }
  const source = post.sources[0];
  const codeHtml = source && source.proposed === undefined ? await highlightFile(source.code, source.language) : null;
  return new Response(embedPostHtml(post, { origin, codeHtml, theme }), {
    headers: { ...EMBED_HEADERS, "Cache-Control": "public, s-maxage=300" },
  });
}
