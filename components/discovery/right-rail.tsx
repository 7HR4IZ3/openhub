import { ChevronRightIcon, MagnifyingGlassIcon } from "@radix-ui/react-icons";
import Link from "next/link";
import { SparkleIcon } from "@/components/ui/action-icons";
import { Suspense } from "react";
import { trendingRepos } from "@/lib/github";
import { HiddenOn, ShownOn } from "@/components/shell/hidden-on";
import { WhoToRead } from "@/components/people/who-to-read";
import { FollowedTags } from "./followed-tags";
import { StartingPoints } from "./starting-points";
import { RepoRow } from "./repo-row";

export function SearchBox({ defaultValue, autoFocus }: { defaultValue?: string; autoFocus?: boolean }) {
  return (
    <form action="/explore" role="search" className="relative">
      <label htmlFor="repo-search" className="sr-only">
        Search OpenHub
      </label>
      <MagnifyingGlassIcon className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-3" />
      <input
        id="repo-search"
        name="q"
        type="search"
        defaultValue={defaultValue}
        autoFocus={autoFocus}
        placeholder="Search posts, people, repositories"
        autoComplete="off"
        className="h-10 w-full rounded-full border border-line bg-surface pr-4 pl-10 text-[16px] transition-colors placeholder:text-ink-3 focus:border-accent focus:outline-none sm:text-sm"
      />
    </form>
  );
}

function TrendingHeading() {
  return (
    <div className="mb-2 flex items-center justify-between">
      <h2 id="trending-heading" className="flex items-center gap-2 font-serif text-[19px] font-semibold tracking-tight">
        <SparkleIcon className="size-[18px] text-accent" />
        New this week
      </h2>
      <Link
        href="/explore"
        className="grid size-8 place-items-center rounded-full text-ink-3 hover:bg-sunken hover:text-ink"
        aria-label="More new repositories"
        title="More"
      >
        <ChevronRightIcon className="size-4" />
      </Link>
    </div>
  );
}

/** New repositories, or nothing at all when GitHub has none to show. */
async function Trending() {
  const repos = await trendingRepos(6).catch(() => null);
  if (repos !== null && repos.length === 0) return null;
  return (
    <section aria-labelledby="trending-heading">
      <TrendingHeading />
      {repos === null ? (
        <p className="text-[13px] text-ink-3">New repositories are unavailable right now.</p>
      ) : (
        <div className="-mx-2">
          {repos.map((r) => (
            <RepoRow key={r.fullName} repo={r} dense />
          ))}
        </div>
      )}
    </section>
  );
}

export function RightRail() {
  return (
    <>
      {/* Explore has its own search and list of new repositories. */}
      <HiddenOn paths={["/explore"]}>
        <SearchBox />
        <Suspense
          fallback={
            <section aria-labelledby="trending-heading">
              <TrendingHeading />
              <div className="h-64 animate-pulse rounded-lg bg-sunken" />
            </section>
          }
        >
          <Trending />
        </Suspense>
      </HiddenOn>
      <ShownOn paths={["/explore"]}>
        <FollowedTags rail />
        <StartingPoints rail />
      </ShownOn>
      <WhoToRead rail />
      <p className="px-1 text-[12px] leading-relaxed text-ink-3">
        Code shown on OpenHub is read from GitHub. Quoted code links back to its repository, commit and license.
      </p>
    </>
  );
}
