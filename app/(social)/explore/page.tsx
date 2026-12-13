import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/shell/page-header";
import { SearchBox } from "@/components/discovery/right-rail";
import { RepoRow } from "@/components/discovery/repo-row";
import { GitHubErrorNote } from "@/components/discovery/github-error";
import { PeopleResults, PostResults } from "@/components/discovery/search-results";
import { Trending } from "@/components/discovery/trending";
import { HashIcon, RepoIcon, SparkleIcon } from "@/components/ui/action-icons";
import { SectionTitle } from "@/components/ui/section-title";
import { Tabs } from "@/components/ui/tabs";
import { searchRepos, trendingRepos, type RepoSummary } from "@/lib/github";
import { isValidRepoPart, parseGitHubBlobUrl, readerBlobUrl } from "@/lib/source";

export const metadata: Metadata = { title: "Explore" };

const STARTING_POINTS = [
  "language:rust stars:>5000",
  "topic:compiler",
  "topic:database stars:>2000",
  "language:go topic:cli",
  "topic:game-engine",
  "language:python topic:machine-learning",
];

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
    }
  } catch {
    // not a URL
  }
  return null;
}

type Tab = "posts" | "people" | "repos";

export default async function ExplorePage({ searchParams }: { searchParams: Promise<{ q?: string; tab?: string }> }) {
  const params = await searchParams;
  const q = (params.q ?? "").trim();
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
  let repos: RepoSummary[] = [];
  let error: unknown = null;
  if (!q || tab === "repos") {
    try {
      repos = q ? await searchRepos(q) : await trendingRepos(20);
    } catch (e) {
      error = e;
    }
  }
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

      {!q && <Trending />}

      {!q && (
        <section aria-label="Starting points" className="border-b border-line">
          <SectionTitle icon={<HashIcon className="size-[18px]" />}>Start here</SectionTitle>
          <div className="no-scrollbar flex gap-2 overflow-x-auto px-4 pb-4 sm:flex-wrap">
            {STARTING_POINTS.map((s) => (
              <Link
                key={s}
                href={`/explore?q=${encodeURIComponent(s)}`}
                className="shrink-0 rounded-full border border-line px-3 py-1.5 font-mono text-[12px] text-ink-2 transition-colors hover:border-accent hover:text-accent"
              >
                {s}
              </Link>
            ))}
          </div>
        </section>
      )}

      {q && tab !== "repos" ? null : error ? (
        <GitHubErrorNote error={error} />
      ) : (
        <section aria-label={q ? "Search results" : "New repositories this week"}>
          {!q && <SectionTitle icon={<SparkleIcon className="size-[18px]" />}>New this week</SectionTitle>}
          {repos.length === 0 ? (
            <p className="px-4 py-12 text-center text-sm text-ink-2">
              {q ? `No repositories matched “${q}”.` : "No new repositories this week yet."}
            </p>
          ) : (
            <div className="divide-y divide-line">
              {repos.map((r) => (
                <RepoRow key={r.fullName} repo={r} />
              ))}
            </div>
          )}
        </section>
      )}
    </>
  );
}
