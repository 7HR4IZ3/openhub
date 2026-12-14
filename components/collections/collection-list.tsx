"use client";

import { ShowMore } from "@/components/ui/show-more";
import { LockClosedIcon } from "@radix-ui/react-icons";
import { usePaginatedQuery } from "convex/react";
import Link from "next/link";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { PostSkeletons } from "@/components/posts/post-list";
import { TourIcon } from "@/components/ui/action-icons";

const PAGE = 20;

export type CollectionSummary = {
  _id: Id<"collections">;
  title: string;
  slug: string;
  description: string | null;
  visibility: "private" | "public";
  itemCount: number;
  held: boolean;
  removed: boolean;
  isTour?: boolean;
};

/** A person's collections, newest first: all of them for the owner, the public ones for anyone else. */
export function CollectionList({
  ownerId,
  login,
  empty,
}: {
  ownerId: Id<"users">;
  login: string;
  empty: React.ReactNode;
}) {
  const { results, status, loadMore } = usePaginatedQuery(
    api.collections.byOwner,
    { ownerId },
    { initialNumItems: PAGE },
  );
  if (status === "LoadingFirstPage") return <PostSkeletons count={2} />;
  if (results.length === 0) return <>{empty}</>;
  return (
    <>
      <CollectionRows collections={results} login={login} />
      {status === "CanLoadMore" && <ShowMore onClick={() => loadMore(PAGE)} />}
    </>
  );
}

export function CollectionRows({ collections, login }: { collections: CollectionSummary[]; login: string }) {
  return (
    <ul>
      {collections.map((c) => (
        <li key={c._id} className="border-b border-line">
          <Link href={`/u/${login}/c/${c.slug}`} className="block px-4 py-3.5 hover:bg-sunken/50">
            <span className="flex items-center gap-2">
              {c.isTour && (
                <span className="shrink-0 text-accent" title="Tour">
                  <TourIcon className="size-[18px]" />
                  <span className="sr-only">Tour:</span>
                </span>
              )}
              <span className="min-w-0 truncate font-serif text-[19px] leading-snug font-semibold">{c.title}</span>
              {c.visibility === "private" && <LockClosedIcon className="shrink-0 text-ink-3" aria-label="Private" />}
              <span className="ml-auto shrink-0 text-[13px] text-ink-3 tabular-nums">
                {c.itemCount} {c.isTour ? (c.itemCount === 1 ? "step" : "steps") : c.itemCount === 1 ? "item" : "items"}
              </span>
            </span>
            {(c.removed || c.held) && (
              <span className="mt-1 inline-block rounded bg-sunken px-1.5 py-0.5 text-[12px] font-medium text-ink-2">
                {c.removed ? "Removed by moderators" : "Waiting for a moderator"}
              </span>
            )}
            {c.description && <span className="mt-0.5 line-clamp-2 block text-[14px] text-ink-2">{c.description}</span>}
          </Link>
        </li>
      ))}
    </ul>
  );
}
