import type { Metadata } from "next";
import { ReactorsView } from "@/components/posts/reactors-view";

export const metadata: Metadata = { title: "Reactions" };

export default async function ReactionsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ReactorsView postId={id} />;
}
