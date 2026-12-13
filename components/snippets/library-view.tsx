"use client";

import { usePaginatedQuery, useQuery } from "convex/react";
import { useEffect, useRef } from "react";
import { api } from "@/convex/_generated/api";
import { PostSkeletons } from "@/components/posts/post-list";
import { Chip, ChipRow } from "@/components/ui/chips";
import { repoKey } from "@/lib/source";
import { SnippetCard } from "./snippet-card";

const PAGE = 15;

/** The viewer's saved snippets, newest first, with a chip per repository. */
export function LibraryView({ repo }: { repo: { owner: string; repo: string } | null }) {
  const repos = useQuery(api.snippets.repos);
  const key = repo ? repoKey(repo.owner, repo.repo) : null;
  const { results, status, loadMore } = usePaginatedQuery(
    api.snippets.list,
    { repoKey: key },
    { initialNumItems: PAGE },
  );
  const sentinel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = sentinel.current;
    if (!el || status !== "CanLoadMore") return;
    const io = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && loadMore(PAGE), {
      rootMargin: "600px",
    });
    io.observe(el);
    return () => io.disconnect();
  }, [status, loadMore]);

  return (
    <>
      {repos && repos.length > 1 && (
        <ChipRow>
          <Chip href="/snippets" active={key === null}>
            All
          </Chip>
          {repos.map((r) => (
            <Chip key={r.repoKey} href={`/snippets?repo=${r.owner}/${r.repo}`} active={r.repoKey === key}>
              {r.owner}/{r.repo}
            </Chip>
          ))}
        </ChipRow>
      )}
      {status === "LoadingFirstPage" ? (
        <PostSkeletons />
      ) : results.length === 0 ? (
        <div className="px-6 py-16 text-center">
          <p className="font-serif text-xl">Keep code you want to come back to</p>
          <p className="mx-auto mt-2 max-w-[42ch] text-sm text-ink-2">
            Select lines in any file and save them, or save the code from a post. Only you can see your library.
          </p>
        </div>
      ) : (
        <div>
          {results.map((s) => (
            <SnippetCard key={s._id} snippet={s} />
          ))}
          <div ref={sentinel} />
          {status === "LoadingMore" && <PostSkeletons count={1} />}
        </div>
      )}
    </>
  );
}
