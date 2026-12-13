import { fetchQuery } from "convex/nextjs";
import { api } from "@/convex/_generated/api";
import { OG_SIZE, OG_TYPE, PlainCardImage, PostCardImage, renderCard } from "@/lib/og";

export const alt = "A post on OpenHub";
export const size = OG_SIZE;
export const contentType = OG_TYPE;
// Rendered on each request, so a post removed or held since never shows.
export const dynamic = "force-dynamic";

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // Read as a signed-out visitor: held posts don't come back at all.
  const post = await fetchQuery(api.posts.get, { postId: id }).catch(() => null);
  if (!post || post.removed || post.held || !post.author) return renderCard(<PlainCardImage />);
  return renderCard(<PostCardImage post={post} />);
}
