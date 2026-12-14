import Image from "@/app/(social)/posts/[id]/opengraph-image";

// The post's share card at an address that never changes, for an embed's
// link-preview tags: Next.js puts a build hash in the opengraph-image
// route's own path. Read as a signed-out visitor, like the post's card.
export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return await Image({ params });
}
