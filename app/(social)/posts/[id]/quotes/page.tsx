import type { Metadata } from "next";
import { QuotesView } from "@/components/posts/quotes-view";

export const metadata: Metadata = { title: "Quotes" };

export default async function QuotesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <QuotesView postId={id} />;
}
