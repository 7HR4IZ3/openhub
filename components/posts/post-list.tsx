"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { api } from "@/convex/_generated/api";
import { useSeededPaginatedQuery } from "@/components/data/seed";
import { POST_LIST_PAGE } from "@/lib/seed-key";
import type { Id } from "@/convex/_generated/dataModel";
import type { PostView } from "@/convex/model";
import { ShowMore } from "@/components/ui/show-more";
import { PostCard, type FeedContext } from "./post-card";

type Source =
  | { kind: "feed" }
  | { kind: "repo"; owner: string; repo: string }
  | { kind: "questions"; owner: string; repo: string }
  | { kind: "author"; authorId: Id<"users"> }
  | { kind: "replies"; authorId: Id<"users"> }
  | { kind: "liked"; userId: Id<"users"> }
  | { kind: "bookmarks" }
  | { kind: "folder"; folderId: Id<"bookmarkFolders"> }
  | { kind: "following" }
  | { kind: "quotes"; postId: Id<"posts"> }
  | { kind: "search"; q: string }
  | { kind: "tag"; tag: string };

type Entry = { post: PostView; context: FeedContext | null };

const PAGE = POST_LIST_PAGE;

function usePosts(source: Source) {
  const feed = useSeededPaginatedQuery(api.posts.feed, source.kind === "feed" ? {} : "skip", { initialNumItems: PAGE });
  const repo = useSeededPaginatedQuery(
    api.posts.byRepo,
    source.kind === "repo" ? { owner: source.owner, repo: source.repo } : "skip",
    { initialNumItems: PAGE },
  );
  const questions = useSeededPaginatedQuery(
    api.posts.questionsByRepo,
    source.kind === "questions" ? { owner: source.owner, repo: source.repo } : "skip",
    { initialNumItems: PAGE },
  );
  const author = useSeededPaginatedQuery(
    api.posts.byAuthor,
    source.kind === "author" ? { authorId: source.authorId } : "skip",
    { initialNumItems: PAGE },
  );
  const replies = useSeededPaginatedQuery(
    api.posts.repliesByAuthor,
    source.kind === "replies" ? { authorId: source.authorId } : "skip",
    { initialNumItems: PAGE },
  );
  const liked = useSeededPaginatedQuery(api.posts.liked, source.kind === "liked" ? { userId: source.userId } : "skip", {
    initialNumItems: PAGE,
  });
  const bookmarks = useSeededPaginatedQuery(api.social.bookmarks, source.kind === "bookmarks" ? {} : "skip", {
    initialNumItems: PAGE,
  });
  const folder = useSeededPaginatedQuery(
    api.bookmarks.inFolder,
    source.kind === "folder" ? { folderId: source.folderId } : "skip",
    { initialNumItems: PAGE },
  );
  const search = useSeededPaginatedQuery(api.search.posts, source.kind === "search" ? { q: source.q } : "skip", {
    initialNumItems: PAGE,
  });
  const following = useSeededPaginatedQuery(api.feeds.following, source.kind === "following" ? {} : "skip", {
    initialNumItems: PAGE,
  });
  const quotes = useSeededPaginatedQuery(
    api.posts.quotes,
    source.kind === "quotes" ? { postId: source.postId } : "skip",
    {
      initialNumItems: PAGE,
    },
  );
  const tag = useSeededPaginatedQuery(api.tags.posts, source.kind === "tag" ? { tag: source.tag } : "skip", {
    initialNumItems: PAGE,
  });
  if (source.kind === "following") {
    return {
      ...following,
      results: following.results.map((e): Entry => ({
        post: e.post,
        context:
          e.reason === "repo" && e.repo
            ? { kind: "repo", repo: e.repo }
            : e.reason === "repost" && e.actorLogin
              ? { kind: "repost", login: e.actorLogin }
              : e.reason === "tag" && e.tag
                ? { kind: "tag", tag: e.tag }
                : null,
      })),
    };
  }
  const list = { feed, repo, questions, author, replies, liked, bookmarks, folder, quotes, search, tag }[source.kind];
  return {
    ...list,
    results: list.results.map((post): Entry => ({ post, context: null })),
  };
}

export function PostList({
  source,
  empty,
  before,
  exclude,
}: {
  source: Source;
  empty: ReactNode;
  /** Shown above the list, such as a pinned post. */
  before?: ReactNode;
  /** A post shown elsewhere on the page, left out of the list. */
  exclude?: Id<"posts">;
}) {
  const { results: all, status, loadMore } = usePosts(source);
  const results = exclude ? all.filter((e) => e.post._id !== exclude) : all;
  const sentinel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = sentinel.current;
    if (!el || status !== "CanLoadMore") return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) loadMore(PAGE);
      },
      { rootMargin: "600px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [status, loadMore]);

  if (status === "LoadingFirstPage") return <PostSkeletons />;
  if (results.length === 0 && !before) return <>{empty}</>;

  return (
    <div>
      {before}
      {results.map(({ post, context }) => (
        <PostCard key={post._id} post={post} context={context} />
      ))}
      <div ref={sentinel} />
      {status === "LoadingMore" && <PostSkeletons count={1} />}
      {status === "CanLoadMore" && <ShowMore onClick={() => loadMore(PAGE)} />}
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
