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
import { TOUR_LIBRARY_PAGE, tourAreaLabel } from "@/lib/tours";
import { cn } from "@/lib/utils";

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

/**
 * "Tours": the staff picks as a row of cards that scrolls sideways, with
 * "All tours" beside the title. At the top of Explore and inside the home
 * feed. Nothing until there are some.
 */
export function StaffPickTours({ className }: { className?: string }) {
  const tours = useQuery(api.tours.staffPicks, {});
  if (!tours || tours.length === 0) return null;
  return (
    <section aria-labelledby="tours" className={cn("border-b border-line", className)}>
      <div className="flex items-end justify-between gap-3 pr-4">
        <SectionTitle id="tours" icon={<TourIcon className="size-[18px]" />}>
          Tours
        </SectionTitle>
        <Link
          href="/explore/tours"
          className="flex shrink-0 items-center gap-0.5 pb-2.5 text-[14px] font-medium text-accent hover:underline"
        >
          All tours
          <ChevronDownIcon className="size-4 -rotate-90" />
        </Link>
      </div>
      <p className="-mt-1 px-4 pb-3 text-[13px] text-ink-3">Famous codebases explained one file at a time.</p>
      <ul className="no-scrollbar flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-4">
        {tours.map((t) => (
          <li key={t._id} className="flex w-[260px] shrink-0 snap-start">
            <TourCard tour={t} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A tour as a card: its area and length, the title in the serif, three lines of description, the repository. */
function TourCard({ tour: t }: { tour: Tour }) {
  return (
    <Link
      href={`/u/${t.owner.login}/c/${t.slug}`}
      className="flex w-full flex-col rounded-2xl border border-line bg-surface p-4 transition-colors hover:bg-sunken/60"
    >
      <span className="flex items-center gap-1.5 text-[12px] text-ink-3">
        <TourIcon className="size-4 shrink-0 text-accent" />
        <span className="truncate">{tourAreaLabel(t.area) ?? "Tour"}</span>
        <span aria-hidden>·</span>
        <span className="shrink-0 tabular-nums">
          {t.itemCount} {t.itemCount === 1 ? "step" : "steps"}
        </span>
      </span>
      <span className="mt-2 line-clamp-2 font-serif text-[18px] leading-snug font-semibold text-balance">
        {t.title}
      </span>
      {t.description && <span className="mt-1 line-clamp-3 text-[13px] leading-snug text-ink-2">{t.description}</span>}
      {t.tourRepo && (
        <span className="mt-auto truncate pt-3 font-mono text-[12px] text-ink-3">
          {t.tourRepo.owner}/{t.tourRepo.repo}
        </span>
      )}
    </Link>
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
