import type { Metadata } from "next";
import type { Id } from "@/convex/_generated/dataModel";
import { SnippetChanges } from "@/components/snippets/snippet-changes";

export const metadata: Metadata = { title: "Changes to saved code" };

export default async function SnippetChangesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <SnippetChanges snippetId={id as Id<"snippets">} />;
}
