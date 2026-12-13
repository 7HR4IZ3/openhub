import type { Metadata } from "next";
import { PageHeader } from "@/components/shell/page-header";
import { BookmarksView } from "@/components/bookmarks/bookmarks-view";

export const metadata: Metadata = { title: "Bookmarks" };

export default async function BookmarksPage({ searchParams }: { searchParams: Promise<{ folder?: string }> }) {
  const { folder } = await searchParams;
  return (
    <>
      <PageHeader title="Bookmarks" subtitle="Only you can see these" />
      <BookmarksView folder={typeof folder === "string" ? folder : null} />
    </>
  );
}
