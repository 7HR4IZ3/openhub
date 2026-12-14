"use client";

import { usePaginatedQuery, useQuery } from "convex/react";
import Link from "next/link";
import type { FunctionReturnType } from "convex/server";
import { api } from "@/convex/_generated/api";
import { Avatar } from "@/components/ui/avatar";
import { ChevronDownIcon, TourIcon } from "@/components/ui/action-icons";
import { SectionTitle } from "@/components/ui/section-title";
import { ShowMore } from "@/components/ui/show-more";
import { Skeleton } from "@/components/ui/skeleton";
import { TOUR_LIBRARY_PAGE } from "@/lib/tours";

type Tour = FunctionReturnType<typeof api.tours.staffPicks>[number];

/** Tour rows: the title in the serif, who made it, how many steps, and the repository when it isn't obvious. */
export function TourRows({ tours, showRepo }: { tours: Tour[]; showRepo: boolean }) {
  return (
    <ul className="divide-y divide-line">
      {tours.map((t) => (
        <li key={t._id}>
          <Link href={`/u/${t.owner.login}/c/${t.slug}`} className="flex gap-3 px-4 py-3 hover:bg-surface/60">
            <TourIcon className="mt-1 size-[18px] shrink-0 text-accent" />
            <span className="min-w-0 flex-1">
              <span className="block font-serif text-[18px] leading-snug font-semibold text-balance">{t.title}</span>
              {t.description && (
                <span className="mt-0.5 line-clamp-2 block text-[14px] text-ink-2">{t.description}</span>
              )}
              <span className="mt-1 flex min-w-0 items-center gap-1.5 text-[13px] text-ink-3">
                <Avatar src={t.owner.avatarUrl} name={t.owner.login} size={16} />
                <span className="truncate">{t.owner.name ?? t.owner.login}</span>
                <span aria-hidden>·</span>
                <span className="shrink-0 tabular-nums">
                  {t.itemCount} {t.itemCount === 1 ? "step" : "steps"}
                </span>
                {showRepo && t.tourRepo && (
                  <>
                    <span aria-hidden>·</span>
                    <span className="truncate font-mono text-[12px]">
                      {t.tourRepo.owner}/{t.tourRepo.repo}
                    </span>
                  </>
                )}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Explore's "Tours": public tours chosen by admins. Nothing until there are some. */
export function StaffPickTours() {
  const tours = useQuery(api.tours.staffPicks, {});
  if (!tours || tours.length === 0) return null;
  return (
    <section aria-labelledby="tours" className="border-b border-line">
      <SectionTitle id="tours" icon={<TourIcon className="size-[18px]" />}>
        Tours
      </SectionTitle>
      <p className="-mt-1 px-4 pb-2 text-[13px] text-ink-3">Codebases explained one file at a time.</p>
      <TourRows tours={tours} showRepo />
      <Link
        href="/explore/tours"
        className="flex w-full items-center justify-center gap-1 border-t border-line py-3 text-[14px] font-medium text-accent hover:bg-sunken/60"
      >
        All tours
        <ChevronDownIcon className="size-[18px] -rotate-90" />
      </Link>
    </section>
  );
}

/** The tour library (`/explore/tours`): every public tour, or one area's, a page at a time. */
export function TourLibrary({ area }: { area: string | null }) {
  const { results, status, loadMore } = usePaginatedQuery(
    api.tours.library,
    { area },
    { initialNumItems: TOUR_LIBRARY_PAGE },
  );
  if (status === "LoadingFirstPage") {
    return (
      <div className="space-y-3 px-4 py-5" aria-hidden>
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
    );
  }
  if (results.length === 0) {
    return <p className="px-4 py-12 text-center text-sm text-ink-2">No tours here yet.</p>;
  }
  return (
    <>
      <TourRows tours={results} showRepo />
      {status === "CanLoadMore" && (
        <ShowMore onClick={() => loadMore(TOUR_LIBRARY_PAGE)} label="More tours" className="border-t border-line" />
      )}
    </>
  );
}

/** A repository's public tours, above its discussion. Nothing when it has none. */
export function RepoTours({ owner, repo }: { owner: string; repo: string }) {
  const tours = useQuery(api.tours.forRepo, { owner, repo });
  if (!tours || tours.length === 0) return null;
  return (
    <section aria-labelledby="repo-tours" className="border-b border-line">
      <h2
        id="repo-tours"
        className="flex items-center gap-2 px-4 pt-3 font-serif text-[19px] font-semibold tracking-tight"
      >
        Tours
      </h2>
      <TourRows tours={tours} showRepo={false} />
    </section>
  );
}
