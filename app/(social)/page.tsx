import Link from "next/link";
import { PageHeader } from "@/components/shell/app-shell";
import { HomeIntro } from "@/components/posts/home-intro";
import { PostList } from "@/components/posts/post-list";

export default function HomePage() {
  return (
    <>
      <PageHeader>
        <h1 className="flex h-14 items-center font-serif text-[21px] font-semibold tracking-tight">Home</h1>
      </PageHeader>
      <HomeIntro />
      <PostList
        source={{ kind: "feed" }}
        empty={
          <div className="px-6 py-16 text-center">
            <p className="font-serif text-xl">No posts yet.</p>
            <p className="mx-auto mt-2 max-w-[40ch] text-sm text-ink-2">
              Open a repository, select a few lines, and start the first conversation.
            </p>
            <Link href="/explore" className="mt-4 inline-block text-sm font-medium text-accent hover:underline">
              Explore repositories
            </Link>
          </div>
        }
      />
    </>
  );
}
