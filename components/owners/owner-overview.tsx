import { StarIcon } from "@radix-ui/react-icons";
import Link from "next/link";
import { MarkdownDoc } from "@/components/reader/markdown-doc";
import { ForkIcon, PinIcon, RepoIcon, TrendingIcon } from "@/components/ui/action-icons";
import { SectionTitle } from "@/components/ui/section-title";
import { getProfileReadme, getShowcase, type GitHubOwner, type ShowcaseRepo } from "@/lib/github";
import { readerBlobUrl, readerTreeUrl } from "@/lib/source";
import { formatCount } from "@/lib/utils";

/**
 * An owner's Overview tab (F53): their profile README, then what they
 * pinned, or their most-starred repositories when nothing is pinned.
 */
export async function OwnerOverview({ owner }: { owner: GitHubOwner }) {
  const [readme, showcase] = await Promise.all([getProfileReadme(owner).catch(() => null), getShowcase(owner)]);
  if (!readme && showcase.repos.length === 0) {
    return (
      <p className="px-6 py-14 text-center text-[15px] text-ink-2">
        {owner.name ?? owner.login} has nothing public on GitHub yet.
      </p>
    );
  }
  return (
    <>
      {readme && (
        <section aria-label="Profile README" className="px-4 pt-4">
          <div className="overflow-hidden rounded-xl border border-line bg-surface">
            <Link
              href={readerBlobUrl(owner.login, readme.repo, readme.ref, readme.path)}
              className="block border-b border-line px-4 py-2.5 font-mono text-[12px] text-ink-3 hover:text-ink"
            >
              {owner.login} / {readme.repo === owner.login ? readme.path : `${readme.repo}/${readme.path}`}
            </Link>
            <div className="px-4 py-5 md:px-6">
              <MarkdownDoc
                text={readme.text}
                owner={owner.login}
                repo={readme.repo}
                sha={readme.ref}
                dir={readme.dir}
              />
            </div>
          </div>
        </section>
      )}
      {showcase.repos.length > 0 && (
        <section aria-labelledby="owner-showcase" className="pb-6">
          <SectionTitle
            id="owner-showcase"
            icon={
              showcase.title === "Pinned" ? (
                <PinIcon className="size-[18px]" />
              ) : (
                <TrendingIcon className="size-[18px]" />
              )
            }
          >
            {showcase.title}
          </SectionTitle>
          <ul className="grid gap-3 px-4 md:grid-cols-2">
            {showcase.repos.map((r) => (
              <li key={r.fullName} className="min-w-0">
                <ShowcaseCard repo={r} owner={owner.login} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

/** A pinned or popular repository; one from another owner shows its full name, as GitHub does. */
function ShowcaseCard({ repo, owner }: { repo: ShowcaseRepo; owner: string }) {
  const own = repo.owner.toLowerCase() === owner.toLowerCase();
  return (
    <Link
      href={readerTreeUrl(repo.owner, repo.name)}
      className="group flex h-full flex-col rounded-xl border border-line bg-surface p-4 transition-colors hover:border-line-strong"
    >
      <span className="flex min-w-0 items-center gap-2">
        <RepoIcon className="size-4 shrink-0 text-ink-3" />
        <span className="min-w-0 truncate text-[15px] font-semibold text-accent group-hover:underline">
          {own ? repo.name : repo.fullName}
        </span>
        {repo.fork && <span className={LABEL}>Fork</span>}
        {repo.archived && <span className={LABEL}>Archived</span>}
      </span>
      <span className="mt-1.5 line-clamp-2 flex-1 text-[14px] text-ink-2">
        {repo.description ?? <span className="text-ink-3">No description</span>}
      </span>
      <span className="mt-3 flex items-center gap-4 text-[12px] text-ink-3">
        {repo.language && (
          <span className="flex min-w-0 items-center gap-1.5">
            <span
              aria-hidden
              className="size-2.5 shrink-0 rounded-full bg-ink-3"
              style={repo.languageColor ? { backgroundColor: repo.languageColor } : undefined}
            />
            <span className="truncate">{repo.language}</span>
          </span>
        )}
        <span className="flex items-center gap-1" title={`${repo.stars} stars`}>
          <StarIcon /> {formatCount(repo.stars)}
        </span>
        {repo.forks > 0 && (
          <span className="flex items-center gap-1" title={`${repo.forks} forks`}>
            <ForkIcon className="size-3.5" /> {formatCount(repo.forks)}
          </span>
        )}
      </span>
    </Link>
  );
}

const LABEL = "shrink-0 rounded-full border border-line px-2 py-px text-[11px] font-medium text-ink-3";
