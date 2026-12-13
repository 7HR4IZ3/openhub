import type { Metadata } from "next";
import { CollectionPage } from "@/components/collections/collection-view";

export async function generateMetadata({ params }: { params: Promise<{ login: string }> }): Promise<Metadata> {
  return { title: `A collection by @${decodeURIComponent((await params).login)}` };
}

export default async function Page({ params }: { params: Promise<{ login: string; slug: string }> }) {
  const { login, slug } = await params;
  return <CollectionPage login={decodeURIComponent(login)} slug={decodeURIComponent(slug)} />;
}
