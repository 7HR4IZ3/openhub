import type { Metadata } from "next";
import { PageHeader } from "@/components/shell/page-header";
import { LibraryView } from "@/components/snippets/library-view";
import { isValidRepoPart } from "@/lib/source";

export const metadata: Metadata = { title: "Library" };

export default async function LibraryPage({ searchParams }: { searchParams: Promise<{ repo?: string }> }) {
  const { repo } = await searchParams;
  const [owner, name] = typeof repo === "string" ? repo.split("/") : [];
  const filter = owner && name && isValidRepoPart(owner) && isValidRepoPart(name) ? { owner, repo: name } : null;
  return (
    <>
      <PageHeader title="Library" subtitle="Only you can see these" />
      <LibraryView repo={filter} />
    </>
  );
}
