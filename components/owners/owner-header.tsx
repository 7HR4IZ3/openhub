import Link from "next/link";
import { CalendarIcon, ExternalLinkIcon, GitHubLogoIcon } from "@radix-ui/react-icons";
import type { GitHubOwner } from "@/lib/github";
import { isGitHubLogin, ownerUrl, ownerWebsite, sponsorsUrl } from "@/lib/owners";
import { formatCount } from "@/lib/utils";
import { BuildingIcon, HeartIcon, LinkIcon, LocationIcon, PeopleIcon, RepoIcon } from "@/components/ui/action-icons";
import { Avatar } from "@/components/ui/avatar";
import { OwnerMember } from "./owner-member";

const joined = new Intl.DateTimeFormat("en", { month: "long", year: "numeric", timeZone: "UTC" });

/**
 * The top of a GitHub owner's page (F53): avatar (square for an
 * organization), name in Newsreader, the login in mono, the bio, and a meta
 * line. Everything shown is public on GitHub. `sponsorable` adds a Sponsor
 * link to their GitHub Sponsors page (F55, 8.7).
 */
export function OwnerHeader({ owner, sponsorable = false }: { owner: GitHubOwner; sponsorable?: boolean }) {
  const org = owner.kind === "Organization";
  const site = ownerWebsite(owner.blog);
  const created = Date.parse(owner.createdAt);
  return (
    <header className="border-b border-line px-4 pt-5 pb-5">
      <div className="flex items-start gap-4">
        <Avatar
          src={owner.avatarUrl}
          name={owner.login}
          size={72}
          className={org ? "shrink-0 rounded-xl max-sm:size-14!" : "shrink-0 max-sm:size-14!"}
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
            <div className="min-w-0">
              <h1 className="font-serif text-[24px] leading-tight font-semibold tracking-[-0.015em] text-pretty sm:text-[28px]">
                {owner.name ?? owner.login}
              </h1>
              <p className="mt-0.5 flex flex-wrap items-center gap-2 text-[14px] text-ink-3">
                <span className="font-mono">{owner.login}</span>
                {org && (
                  <span className="rounded-full bg-sunken px-2 py-0.5 text-[11px] font-medium text-ink-2">
                    Organization
                  </span>
                )}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <OwnerMember login={owner.login} />
              {sponsorable && (
                <a
                  href={sponsorsUrl(owner.login)}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={`Sponsor ${owner.login} on GitHub`}
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-line-strong bg-surface px-3 text-[13px] font-medium transition-colors hover:bg-sunken max-sm:w-9 max-sm:justify-center max-sm:px-0"
                >
                  <HeartIcon className="size-4 text-like" />
                  <span className="max-sm:sr-only">Sponsor</span>
                </a>
              )}
              <a
                href={`https://github.com/${owner.login}`}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Open on GitHub"
                title="Open on GitHub"
                className="inline-flex size-9 shrink-0 items-center justify-center rounded-full border border-line-strong bg-surface transition-colors hover:bg-sunken"
              >
                <GitHubLogoIcon className="size-4" />
              </a>
            </div>
          </div>
        </div>
      </div>
      {owner.bio && <p className="mt-3 max-w-[70ch] text-[15px] leading-snug text-pretty">{owner.bio}</p>}
      <ul className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px] text-ink-3">
        {owner.company && (
          <li className="flex min-w-0 items-center gap-1.5">
            <BuildingIcon className="size-[15px] shrink-0" />
            <Company text={owner.company} />
          </li>
        )}
        {owner.location && (
          <li className="flex min-w-0 items-center gap-1.5">
            <LocationIcon className="size-[15px] shrink-0" />
            <span className="truncate">{owner.location}</span>
          </li>
        )}
        {site && (
          <li className="min-w-0">
            <a
              href={site.href}
              target="_blank"
              rel="nofollow ugc noopener noreferrer"
              className="flex min-w-0 items-center gap-1.5 text-accent hover:underline"
            >
              <LinkIcon className="size-[15px] shrink-0" />
              <span className="truncate">{site.label}</span>
              <ExternalLinkIcon className="shrink-0 opacity-70" />
            </a>
          </li>
        )}
        {owner.followers !== null && (
          <li className="flex items-center gap-1.5">
            <PeopleIcon className="size-[15px] shrink-0" />
            <span>
              <span className="font-semibold text-ink tabular-nums">{formatCount(owner.followers)}</span>{" "}
              {owner.followers === 1 ? "follower" : "followers"} ·{" "}
              <span className="font-semibold text-ink tabular-nums">{formatCount(owner.following ?? 0)}</span> following
            </span>
          </li>
        )}
        <li className="flex items-center gap-1.5">
          <RepoIcon className="size-[15px] shrink-0" />
          <span>
            <span className="font-semibold text-ink tabular-nums">{formatCount(owner.publicRepos)}</span> public{" "}
            {owner.publicRepos === 1 ? "repository" : "repositories"}
          </span>
        </li>
        {Number.isFinite(created) && (
          <li className="flex items-center gap-1.5">
            <CalendarIcon /> On GitHub since {joined.format(created)}
          </li>
        )}
      </ul>
    </header>
  );
}

/** A company; "@vercel" names a GitHub organization, so it links to its page as on GitHub. */
function Company({ text }: { text: string }) {
  const parts = text.split(/(@[A-Za-z0-9-]+)/);
  return (
    <span className="truncate">
      {parts.map((part, i) =>
        part.startsWith("@") && isGitHubLogin(part.slice(1)) ? (
          <Link key={i} href={ownerUrl(part.slice(1))} className="text-ink-2 hover:text-accent hover:underline">
            {part}
          </Link>
        ) : (
          part
        ),
      )}
    </span>
  );
}
