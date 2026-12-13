import type { Metadata } from "next";
import { MyCollections } from "@/components/collections/my-collections";
import { PageHeader } from "@/components/shell/page-header";
import { LibraryView } from "@/components/snippets/library-view";
import { Tabs } from "@/components/ui/tabs";
import { isValidRepoPart } from "@/lib/source";

export const metadata: Metadata = { title: "Library" };

export default async function LibraryPage({
  searchParams,
}: {
  searchParams: Promise<{ repo?: string; tab?: string }>;
}) {
  const { repo, tab } = await searchParams;
  const collections = tab === "collections";
  const [owner, name] = typeof repo === "string" ? repo.split("/") : [];
  const filter = owner && name && isValidRepoPart(owner) && isValidRepoPart(name) ? { owner, repo: name } : null;
  return (
    <>
      <PageHeader title="Library" subtitle="Only you can see your snippets">
        <Tabs
          label="Library"
          items={[
            { key: "snippets", label: "Snippets", href: "/snippets", active: !collections },
            { key: "collections", label: "Collections", href: "/snippets?tab=collections", active: collections },
          ]}
        />
      </PageHeader>
      {collections ? <MyCollections /> : <LibraryView repo={filter} />}
    </>
  );
}
