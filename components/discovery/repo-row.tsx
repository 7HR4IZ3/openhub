import { StarIcon } from "@radix-ui/react-icons";
import Link from "next/link";
import type { RepoSummary } from "@/lib/github";
import { formatCount, timeAgo } from "@/lib/utils";
import { Avatar } from "@/components/ui/avatar";
import { ReplyIcon } from "@/components/ui/action-icons";
import { DISCUSSED_CAP } from "@/lib/source";

/**
 * `posts`: how many posts the repository has on OpenHub (counted up to 100).
 * `inOwner`: on the owner's own page (F53), so the name stands alone, with
 * Fork and Archived labels and when it was last pushed to.
 */
export function RepoRow({
  repo,
  dense = false,
  posts = 0,
  inOwner = false,
}: {
  repo: RepoSummary;
  dense?: boolean;
  posts?: number;
  inOwner?: boolean;
}) {
  const pushed = Date.parse(repo.pushedAt);
  return (
    <Link
      href={`/repos/${repo.owner}/${repo.name}`}
      className={
        dense ? "group block rounded-lg px-2 py-2 hover:bg-sunken" : "group block px-4 py-4 hover:bg-surface/60"
      }
    >
      {inOwner ? (
        <div className="flex items-center gap-2">
          <span className="min-w-0 truncate text-[15px] font-semibold group-hover:underline">{repo.name}</span>
          {repo.fork && <span className={LABEL}>Fork</span>}
          {repo.archived && <span className={LABEL}>Archived</span>}
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <Avatar src={repo.ownerAvatar} name={repo.owner} size={dense ? 18 : 20} className="rounded-md" />
          <span className="min-w-0 truncate text-[14px]">
            <span className="text-ink-2">{repo.owner}/</span>
            <span className="font-semibold group-hover:underline">{repo.name}</span>
          </span>
        </div>
      )}
      {repo.description && (
        <p
          className={dense ? "mt-1 line-clamp-2 text-[13px] text-ink-2" : "mt-1.5 line-clamp-2 text-[14px] text-ink-2"}
        >
          {repo.description}
        </p>
      )}
      <div className="mt-1.5 flex min-w-0 items-center gap-3 text-[12px] text-ink-3">
        <span className="inline-flex items-center gap-1">
          <StarIcon /> {formatCount(repo.stars)}
        </span>
        {repo.language && <span>{repo.language}</span>}
        {!dense && repo.license && <span className={inOwner ? "max-sm:hidden" : undefined}>{repo.license}</span>}
        {inOwner && Number.isFinite(pushed) && <span className="truncate">Updated {timeAgo(pushed)}</span>}
        {posts > 0 && (
          <span
            className="inline-flex items-center gap-1 text-accent"
            title={`${posts >= DISCUSSED_CAP ? `${DISCUSSED_CAP}+` : posts} ${posts === 1 ? "post" : "posts"} on OpenHub`}
          >
            <ReplyIcon className="size-3.5" />
            {posts >= DISCUSSED_CAP ? `${DISCUSSED_CAP}+` : posts}
            <span className="sr-only">{posts === 1 ? "post" : "posts"} on OpenHub</span>
          </span>
        )}
      </div>
    </Link>
  );
}

const LABEL = "shrink-0 rounded-full border border-line px-2 py-px text-[11px] font-medium text-ink-3";
