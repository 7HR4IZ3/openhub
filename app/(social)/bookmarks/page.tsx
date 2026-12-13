import type { Metadata } from "next";
import { PageHeader } from "@/components/shell/page-header";
import { PostList } from "@/components/posts/post-list";

export const metadata: Metadata = { title: "Bookmarks" };

export default function BookmarksPage() {
  return (
    <>
      <PageHeader title="Bookmarks" subtitle="Only you can see these" />
      <PostList
        source={{ kind: "bookmarks" }}
        empty={
          <div className="px-6 py-16 text-center">
            <p className="font-serif text-xl">Save posts for later</p>
            <p className="mx-auto mt-2 max-w-[40ch] text-sm text-ink-2">
              Tap the bookmark on any post to keep it here. Nobody else sees what you save.
            </p>
          </div>
        }
      />
    </>
  );
}
