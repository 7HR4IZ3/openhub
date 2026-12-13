import Link from "next/link";
import { Wordmark } from "@/components/ui/wordmark";
import { PageHeader } from "@/components/shell/page-header";
import { HomeIntro } from "@/components/posts/home-intro";
import { PostList } from "@/components/posts/post-list";

export default function HomePage() {
  return (
    <>
      <PageHeader title="Home" mobileTitle={<Wordmark />} />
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
