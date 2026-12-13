import { ExternalLinkIcon, GitHubLogoIcon, StarIcon } from "@radix-ui/react-icons";
import Link from "next/link";
import type { RepoSummary } from "@/lib/github";
import { readerTreeUrl, shortSha } from "@/lib/source";
import { Avatar } from "@/components/ui/avatar";
import { formatCount, timeAgo } from "@/lib/utils";

export function RepoHeader({ repo, refName, sha }: { repo: RepoSummary; refName: string; sha: string }) {
  return (
    <header className="border-b border-line px-4 pt-5 pb-4 md:px-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <Avatar src={repo.ownerAvatar} name={repo.owner} size={28} className="rounded-md" />
            <h1 className="min-w-0 truncate font-serif text-[24px] leading-tight tracking-[-0.015em] sm:text-[28px]">
              <span className="text-ink-2">{repo.owner} / </span>
              <Link href={readerTreeUrl(repo.owner, repo.name)} className="font-semibold hover:underline">
                {repo.name}
              </Link>
            </h1>
            {repo.archived && (
              <span className="rounded-full bg-sunken px-2 py-0.5 text-[11px] font-medium text-ink-2">Archived</span>
            )}
          </div>
          {repo.description && <p className="mt-2 max-w-[70ch] text-[15px] text-ink-2">{repo.description}</p>}
        </div>
        <a
          href={`https://github.com/${repo.fullName}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-9 items-center gap-2 rounded-md border border-line-strong bg-surface px-3 text-[13px] font-medium hover:bg-sunken"
        >
          <GitHubLogoIcon /> GitHub <ExternalLinkIcon className="text-ink-3" />
        </a>
      </div>
      <dl className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-ink-3">
        <div className="flex items-center gap-1">
          <StarIcon />
          <dt className="sr-only">Stars</dt>
          <dd>{formatCount(repo.stars)}</dd>
        </div>
        {repo.language && (
          <div>
            <dt className="sr-only">Language</dt>
            <dd>{repo.language}</dd>
          </div>
        )}
        {repo.license && (
          <div>
            <dt className="sr-only">License</dt>
            <dd>{repo.license}</dd>
          </div>
        )}
        <div>
          <dt className="sr-only">Last push</dt>
          <dd>Updated {timeAgo(new Date(repo.pushedAt).getTime())}</dd>
        </div>
        <div className="font-mono text-[12px]" title={`Reading commit ${sha}`}>
          <dt className="sr-only">Commit</dt>
          <dd>
            {refName === sha ? "" : `${refName} @ `}
            {shortSha(sha)}
          </dd>
        </div>
      </dl>
    </header>
  );
}
