import { ExternalLinkIcon, GitHubLogoIcon, StarIcon } from "@radix-ui/react-icons";
import Link from "next/link";
import type { RepoSummary } from "@/lib/github";
import { isValidTopic, languageTag, readerTreeUrl, tagHref, topicTag } from "@/lib/source";
import { TagChips } from "@/components/discovery/tags";
import { Avatar } from "@/components/ui/avatar";
import { BadgeCopy } from "@/components/repos/badge-copy";
import { RepoFollowButton } from "@/components/repos/repo-follow-button";
import { ownerUrl } from "@/lib/owners";
import { formatCount, timeAgo } from "@/lib/utils";

export function RepoHeader({ repo }: { repo: RepoSummary }) {
  const topics = repo.topics.filter((t) => isValidTopic(t)).map(topicTag);
  return (
    <header className="border-b border-line px-4 pt-4 pb-4 md:px-6 md:pt-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <Link href={ownerUrl(repo.owner)} className="shrink-0" aria-label={`${repo.owner} on GitHub`} tabIndex={-1}>
              <Avatar src={repo.ownerAvatar} name={repo.owner} size={28} className="rounded-md" />
            </Link>
            <h1 className="min-w-0 truncate font-serif text-[22px] leading-tight tracking-[-0.015em] sm:text-[28px]">
              <span className="text-ink-2">
                <Link href={ownerUrl(repo.owner)} className="hover:text-ink hover:underline">
                  {repo.owner}
                </Link>
                <span className="text-ink-3"> / </span>
              </span>
              <Link href={readerTreeUrl(repo.owner, repo.name)} className="font-semibold hover:underline">
                {repo.name}
              </Link>
            </h1>
            {repo.archived && (
              <span className="rounded-full bg-sunken px-2 py-0.5 text-[11px] font-medium text-ink-2">Archived</span>
            )}
          </div>
          {repo.description && (
            <p className="mt-2 max-w-[70ch] text-[14px] text-ink-2 sm:text-[15px]">{repo.description}</p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <RepoFollowButton owner={repo.owner} repo={repo.name} />
          <a
            href={`https://github.com/${repo.fullName}`}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Open on GitHub"
            className="inline-flex h-9 shrink-0 items-center gap-2 rounded-full border border-line-strong bg-surface px-3 text-[13px] font-medium transition-colors hover:bg-sunken max-sm:w-9 max-sm:justify-center max-sm:px-0"
          >
            <GitHubLogoIcon className="size-4" />
            <span className="max-sm:hidden">GitHub</span>
            <ExternalLinkIcon className="text-ink-3 max-sm:hidden" />
          </a>
        </div>
      </div>
      <dl className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-ink-3">
        <div>
          <dt className="sr-only">Stars</dt>
          <dd className="flex items-center gap-1">
            <StarIcon />
            {formatCount(repo.stars)}
          </dd>
        </div>
        {repo.language && (
          <div>
            <dt className="sr-only">Language</dt>
            <dd>
              <Link href={tagHref(languageTag(repo.language))} className="hover:text-accent hover:underline">
                {repo.language}
              </Link>
            </dd>
          </div>
        )}
        {repo.license && (
          <div>
            <dt className="sr-only">License</dt>
            <dd>{repo.license}</dd>
          </div>
        )}
        {Number.isFinite(Date.parse(repo.pushedAt)) && (
          <div>
            <dt className="sr-only">Last push</dt>
            <dd>Updated {timeAgo(Date.parse(repo.pushedAt))}</dd>
          </div>
        )}
        <div>
          <dt className="sr-only">Badge</dt>
          <dd>
            <BadgeCopy owner={repo.owner} repo={repo.name} />
          </dd>
        </div>
      </dl>
      {topics.length > 0 && (
        <TagChips
          tags={topics}
          className="mt-3 max-sm:flex-nowrap max-sm:overflow-x-auto max-sm:no-scrollbar max-sm:-mx-4 max-sm:px-4"
        />
      )}
    </header>
  );
}
