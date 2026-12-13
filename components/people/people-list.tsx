"use client";

import { usePaginatedQuery } from "convex/react";
import Link from "next/link";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { FollowButton } from "./follow-button";

const PAGE = 30;

/** Followers or following of one person, each with a Follow button. */
export function PeopleList({ userId, which }: { userId: Id<"users">; which: "followers" | "following" }) {
  const { results, status, loadMore } = usePaginatedQuery(
    which === "followers" ? api.social.followers : api.social.following,
    { userId },
    { initialNumItems: PAGE },
  );
  if (status === "LoadingFirstPage") return <PeopleSkeleton />;
  if (results.length === 0) {
    return (
      <p className="px-4 py-12 text-center text-sm text-ink-3">
        {which === "followers" ? "No followers yet." : "Not following anyone yet."}
      </p>
    );
  }
  return (
    <>
      <ul>
        {results.map(({ user, viewerFollows, isViewer }) => (
          <li key={user._id} className="flex items-center gap-3 border-b border-line px-4 py-3">
            <Link href={`/u/${user.login}`} className="flex min-w-0 flex-1 items-center gap-3">
              <Avatar src={user.avatarUrl} name={user.login} size={40} />
              <span className="min-w-0">
                <span className="block truncate text-[15px] font-semibold hover:underline">{user.name ?? user.login}</span>
                <span className="block truncate text-[14px] text-ink-3">@{user.login}</span>
              </span>
            </Link>
            {!isViewer && <FollowButton userId={user._id} login={user.login} following={viewerFollows} />}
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

export function PeopleSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div aria-hidden>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex items-center gap-3 border-b border-line px-4 py-3">
          <div className="size-10 animate-pulse rounded-full bg-sunken" />
          <div className="flex-1 space-y-2">
            <div className="h-3.5 w-32 animate-pulse rounded bg-sunken" />
            <div className="h-3 w-20 animate-pulse rounded bg-sunken" />
          </div>
        </div>
      ))}
    </div>
  );
}
