import { fetchQuery } from "convex/nextjs";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/shell/page-header";
import { SearchBox } from "@/components/discovery/right-rail";
import { RepoRow } from "@/components/discovery/repo-row";
import { FollowedTags } from "@/components/discovery/followed-tags";
import { ReadablePicks } from "@/components/discovery/readable-picks";
import { RepoFilters } from "@/components/discovery/repo-filters";
import { StartingPoints } from "@/components/discovery/starting-points";
import { GitHubErrorNote } from "@/components/discovery/github-error";
import { PeopleResults, PostResults } from "@/components/discovery/search-results";
import { Trending } from "@/components/discovery/trending";
import { StaffPickTours } from "@/components/tours/tour-list";
import { Seeded } from "@/components/data/seeded";
import { seedQuery } from "@/lib/seed";
import { RepoIcon, SparkleIcon } from "@/components/ui/action-icons";
import { SectionTitle } from "@/components/ui/section-title";
import { Tabs } from "@/components/ui/tabs";
import { searchRepos, trendingRepos, type RepoSummary } from "@/lib/github";
import { api } from "@/convex/_generated/api";
import {
  isValidRepoPart,
  parseGitHubBlobUrl,
  parseRepoFilters,
  readerBlobUrl,
  repoKey,
  repoSearchQuery,
  type RepoFilters as RepoFiltersValue,
  swapTarget,
} from "@/lib/source";
import { isGitHubLogin, ownerUrl } from "@/lib/owners";
import { GitHubLogoIcon } from "@radix-ui/react-icons";

export const metadata: Metadata = { title: "Explore" };

/** Sends pasted GitHub links and `owner/repo` straight to the reader. */
function directTarget(q: string): string | null {
  const blob = parseGitHubBlobUrl(q);
  if (blob) return readerBlobUrl(blob.owner, blob.repo, blob.ref, blob.path, blob.range);
  try {
    const url = new URL(q);
    if (url.hostname === "github.com") {
      const [owner, repo] = url.pathname.split("/").filter(Boolean);
      if (owner && repo && isValidRepoPart(owner) && isValidRepoPart(repo)) {
        return `/repos/${owner}/${repo.replace(/\.git$/, "")}`;
      }
      if (owner && !repo) return swapTarget(`/${owner}`);
    }
  } catch {
    // not a URL
  }
  return null;
}

type Tab = "posts" | "people" | "repos";

/** A repository search with Explore's filters as GitHub qualifiers. */
async function findRepos(q: string, filters: RepoFiltersValue): Promise<RepoSummary[]> {
  const search = repoSearchQuery(q, filters, Date.now());
  return await searchRepos(search.q, search.sort);
}

/** OpenHub post counts for a page of results; none if Convex can't be reached. */
async function discussion(repos: RepoSummary[]): Promise<Map<string, number>> {
  if (repos.length === 0) return new Map();
  const keys = repos.map((r) => repoKey(r.owner, r.name));
  const counts = await fetchQuery(api.repos.discussed, { repoKeys: keys }).catch(() => []);
  return new Map(counts.map((c) => [c.repoKey, c.posts]));
}

export default async function ExplorePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const q = (typeof params.q === "string" ? params.q : "").trim();
  const target = q ? directTarget(q) : null;
  if (target) redirect(target);
  // A repository-style query ("owner/repo", "language:rust") starts on Repositories.
  const repoish = /^[\w.-]+\/[\w.-]+$/.test(q) || /\b(language|topic|stars|user|org):/.test(q);
  const tab: Tab =
    params.tab === "people" || params.tab === "repos" || params.tab === "posts"
      ? params.tab
      : repoish
        ? "repos"
        : "posts";

  const slash = /^([\w.-]+)\/([\w.-]+)$/.exec(q);
  // "@tokio-rs" or a bare login: the GitHub account's page is a tap away (F53).
  const account = /^@?([A-Za-z0-9-]+)$/.exec(q)?.[1] ?? null;
  const accountLogin = account && isGitHubLogin(account) ? account : null;
  const filters = parseRepoFilters(params);
  let repos: RepoSummary[] = [];
  let error: unknown = null;
  if (!q || tab === "repos") {
    try {
      repos = q ? await findRepos(q, filters) : await trendingRepos(20);
    } catch (e) {
      error = e;
    }
  }
  const posts = await discussion(repos);
  if (q && filters.discussed) repos = repos.filter((r) => posts.has(repoKey(r.owner, r.name)));
  const href = (t: Tab) => `/explore?${new URLSearchParams({ q, tab: t })}`;

  return (
    <>
      <PageHeader>
        <div className="flex items-center gap-3 px-4 py-2.5">
          <h1 className="sr-only">Explore</h1>
          <div className="min-w-0 flex-1">
            <SearchBox defaultValue={q} autoFocus={!q} />
          </div>
        </div>
        {q && (
          <Tabs
            label="Results"
            items={[
              { key: "posts", label: "Posts", href: href("posts"), active: tab === "posts" },
              { key: "people", label: "People", href: href("people"), active: tab === "people" },
              { key: "repos", label: "Repositories", href: href("repos"), active: tab === "repos" },
            ]}
          />
        )}
      </PageHeader>

      {q && tab === "repos" && <RepoFilters q={q} filters={filters} />}
      {q && tab === "posts" && <PostResults q={q} />}
      {q && tab === "people" && <PeopleResults q={q} />}

      {slash && tab === "repos" && (
        <Link
          href={`/repos/${slash[1]}/${slash[2]}`}
          className="block border-b border-line px-4 py-3 text-sm hover:bg-surface/60"
        >
          <span className="inline-flex items-center gap-2">
            <RepoIcon className="size-4 text-accent" />
            <span className="font-semibold">{q}</span>
          </span>
        </Link>
      )}

      {accountLogin && tab !== "posts" && (
        <Link
          href={ownerUrl(accountLogin)}
          className="block border-b border-line px-4 py-3 text-sm hover:bg-surface/60"
        >
          <span className="inline-flex items-center gap-2">
            <GitHubLogoIcon className="size-4 text-accent" />
            <span className="font-semibold">{accountLogin}</span>
            <span className="text-ink-3">on GitHub</span>
          </span>
        </Link>
      )}

      {/* Tours first: the easiest way in for someone who doesn't know where to start. */}
      {!q && <StaffPickTours />}
      {!q && (
        <Seeded seeds={seedQuery(api.trending.get, {})}>
          <Trending />
        </Seeded>
      )}
      {!q && <ReadablePicks limit={5} more />}

      {/* From 1024px the right rail shows these instead. */}
      {!q && <FollowedTags className="lg:hidden" />}
      {!q && <StartingPoints className="lg:hidden" />}

      {q && tab !== "repos" ? null : error ? (
        <GitHubErrorNote error={error} />
      ) : (
        <section aria-label={q ? "Search results" : "New repositories this week"}>
          {!q && <SectionTitle icon={<SparkleIcon className="size-[18px]" />}>New this week</SectionTitle>}
          {repos.length === 0 ? (
            <p className="px-4 py-12 text-center text-sm text-ink-2">
              {!q
                ? "No new repositories this week yet."
                : filters.discussed
                  ? `No repositories matching “${q}” have posts on OpenHub yet.`
                  : `No repositories matched “${q}”.`}
            </p>
          ) : (
            <div className="divide-y divide-line">
              {repos.map((r) => (
                <RepoRow key={r.fullName} repo={r} posts={posts.get(repoKey(r.owner, r.name)) ?? 0} />
              ))}
            </div>
          )}
        </section>
      )}
    </>
  );
}
