import type { Metadata } from "next";
import { PageHeader } from "@/components/shell/page-header";
import { DraftsView } from "@/components/posts/drafts-view";

export const metadata: Metadata = { title: "Drafts" };

export default function DraftsPage() {
  return (
    <>
      <PageHeader title="Drafts" subtitle="Only you can see these" back="/compose" />
      <DraftsView />
    </>
  );
}
