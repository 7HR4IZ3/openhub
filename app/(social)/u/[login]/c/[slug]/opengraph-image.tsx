import { fetchQuery } from "convex/nextjs";
import { api } from "@/convex/_generated/api";
import { CollectionCardImage, OG_SIZE, OG_TYPE, PlainCardImage, renderCard } from "@/lib/og";

export const alt = "A collection on OpenHub";
export const size = OG_SIZE;
export const contentType = OG_TYPE;
export const dynamic = "force-dynamic";

export default async function Image({ params }: { params: Promise<{ login: string; slug: string }> }) {
  const p = await params;
  // Signed out, a private, held or removed collection comes back as null.
  const collection = await fetchQuery(api.collections.get, {
    login: decodeURIComponent(p.login),
    slug: decodeURIComponent(p.slug),
  }).catch(() => null);
  if (!collection || collection.held || collection.removed || collection.visibility !== "public") {
    return renderCard(<PlainCardImage />);
  }
  return renderCard(
    <CollectionCardImage
      title={collection.title}
      description={collection.description}
      login={collection.owner.login}
      items={collection.itemCount}
    />,
  );
}
