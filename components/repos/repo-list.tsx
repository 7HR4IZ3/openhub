"use client";

import { usePaginatedQuery } from "convex/react";
import Link from "next/link";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { PeopleSkeleton } from "@/components/people/people-list";
import { RepoIcon } from "@/components/ui/action-icons";
import { Button } from "@/components/ui/button";
import { readerTreeUrl } from "@/lib/source";
import { RepoFollowButton } from "./repo-follow-button";

const PAGE = 30;

/** Repositories a person follows. */
export function RepoList({ userId }: { userId: Id<"users"> }) {
  const { results, status, loadMore } = usePaginatedQuery(
    api.repos.followedBy,
    { userId },
    { initialNumItems: PAGE },
  );
  if (status === "LoadingFirstPage") return <PeopleSkeleton />;
  if (results.length === 0) {
    return (
      <p className="px-4 py-12 text-center text-sm text-ink-3">
        Not following any repositories yet.
      </p>
    );
  }
  return (
    <>
      <ul>
        {results.map((r) => (
          <li
            key={`${r.owner}/${r.repo}`}
            className="flex items-center gap-3 border-b border-line px-4 py-3"
          >
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-sunken text-ink-2">
              <RepoIcon className="size-5" />
            </span>
            <Link
              href={readerTreeUrl(r.owner, r.repo)}
              className="min-w-0 flex-1 truncate text-[15px] hover:underline"
            >
              <span className="text-ink-2">{r.owner}/</span>
              <span className="font-semibold">{r.repo}</span>
            </Link>
            <RepoFollowButton owner={r.owner} repo={r.repo} />
          </li>
        ))}
      </ul>
      {status === "CanLoadMore" && (
        <div className="flex justify-center py-4">
          <Button variant="ghost" size="sm" onClick={() => loadMore(PAGE)}>
            Show more
          </Button>
        </div>
      )}
    </>
  );
}
