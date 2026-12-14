import type { Metadata } from "next";
import { fetchQuery } from "convex/nextjs";
import { api } from "@/convex/_generated/api";
import { CollectionPage } from "@/components/collections/collection-view";
import { cardText } from "@/lib/og";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ login: string; slug: string }>;
}): Promise<Metadata> {
  const p = await params;
  const login = decodeURIComponent(p.login);
  const collection = await fetchQuery(api.collections.get, { login, slug: decodeURIComponent(p.slug) }).catch(
    () => null,
  );
  if (!collection) return { title: `A collection by @${login}` };
  return {
    title: `${collection.title} · @${collection.owner.login}`,
    description: collection.description
      ? cardText(collection.description, 200)
      : `A collection by @${collection.owner.login} on OpenHub.`,
    alternates: { canonical: `/u/${collection.owner.login}/c/${collection.slug}` },
  };
}

export default async function Page({ params }: { params: Promise<{ login: string; slug: string }> }) {
  const { login, slug } = await params;
  return <CollectionPage login={decodeURIComponent(login)} slug={decodeURIComponent(slug)} />;
}
