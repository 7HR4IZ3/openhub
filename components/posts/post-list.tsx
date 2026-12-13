"use client";

import { usePaginatedQuery } from "convex/react";
import { useEffect, useRef, type ReactNode } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { PostCard } from "./post-card";

type Source =
  | { kind: "feed" }
  | { kind: "repo"; owner: string; repo: string }
  | { kind: "author"; authorId: Id<"users"> }
  | { kind: "bookmarks" };

const PAGE = 15;

function usePosts(source: Source) {
  const feed = usePaginatedQuery(api.posts.feed, source.kind === "feed" ? {} : "skip", { initialNumItems: PAGE });
  const repo = usePaginatedQuery(
    api.posts.byRepo,
    source.kind === "repo" ? { owner: source.owner, repo: source.repo } : "skip",
    { initialNumItems: PAGE },
  );
  const author = usePaginatedQuery(
    api.posts.byAuthor,
    source.kind === "author" ? { authorId: source.authorId } : "skip",
    { initialNumItems: PAGE },
  );
  const bookmarks = usePaginatedQuery(api.social.bookmarks, source.kind === "bookmarks" ? {} : "skip", {
    initialNumItems: PAGE,
  });
  return { feed, repo, author, bookmarks }[source.kind];
}

export function PostList({ source, empty }: { source: Source; empty: ReactNode }) {
  const { results, status, loadMore } = usePosts(source);
  const sentinel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = sentinel.current;
    if (!el || status !== "CanLoadMore") return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) loadMore(PAGE);
    }, { rootMargin: "600px" });
    io.observe(el);
    return () => io.disconnect();
  }, [status, loadMore]);

  if (status === "LoadingFirstPage") return <PostSkeletons />;
  if (results.length === 0) return <>{empty}</>;

  return (
    <div>
      {results.map((post) => (
        <PostCard key={post._id} post={post} />
      ))}
      <div ref={sentinel} />
      {status === "LoadingMore" && <PostSkeletons count={1} />}
      {status === "CanLoadMore" && (
        <div className="flex justify-center py-4">
          <button
            type="button"
            onClick={() => loadMore(PAGE)}
            className="rounded-md px-3 py-2 text-sm text-ink-2 hover:bg-sunken"
          >
            Load more
          </button>
        </div>
      )}
    </div>
  );
}

export function PostSkeletons({ count = 3 }: { count?: number }) {
  return (
    <div aria-hidden>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex gap-3 border-b border-line px-4 py-5">
          <div className="size-10 shrink-0 animate-pulse rounded-full bg-sunken" />
          <div className="flex-1 space-y-2.5">
            <div className="h-3.5 w-1/3 animate-pulse rounded bg-sunken" />
            <div className="h-3.5 w-full animate-pulse rounded bg-sunken" />
            <div className="h-3.5 w-4/5 animate-pulse rounded bg-sunken" />
          </div>
        </div>
      ))}
    </div>
  );
}
