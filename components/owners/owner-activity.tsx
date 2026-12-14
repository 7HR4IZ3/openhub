import Link from "next/link";
import type { ReactNode } from "react";
import { GitHubErrorNote } from "@/components/discovery/github-error";
import { CommitIcon, MergeIcon, PullRequestIcon, RepoIcon, TagIcon } from "@/components/ui/action-icons";
import { getOwnerEvents, type GitHubOwner } from "@/lib/github";
import { activityDayLabel, groupActivity, type OwnerActivity } from "@/lib/owners";

/**
 * A person's Activity tab (F53): their public GitHub events from the last
 * 90 days — pushes, pull requests opened and merged, releases and new
 * repositories — grouped by day. Each opens in the reader: a push or a pull
 * request as a comparison at full SHAs, a release at its tag.
 */
export async function OwnerActivity({ owner }: { owner: GitHubOwner }) {
  let days;
  try {
    days = groupActivity(await getOwnerEvents(owner.login));
  } catch (e) {
    return <GitHubErrorNote error={e} />;
  }
  if (days.length === 0) {
    return (
      <p className="mx-auto max-w-[44ch] px-6 py-14 text-center text-[15px] text-ink-2">
        No public pushes, pull requests or releases from {owner.name ?? owner.login} in the last 90 days.
      </p>
    );
  }
  const now = new Date();
  return (
    <section aria-label="Activity" className="pb-6">
      {days.map((d) => (
        <div key={d.day}>
          <h2 className="px-4 pt-5 pb-1.5 text-[13px] font-medium text-ink-2">
            <time dateTime={d.day}>{activityDayLabel(d.day, now)}</time>
          </h2>
          <ul className="divide-y divide-line border-y border-line">
            {d.items.map((item) => (
              <li key={item.id}>
                <ActivityRow item={item} login={owner.login} />
              </li>
            ))}
          </ul>
        </div>
      ))}
      <p className="px-4 pt-5 text-center text-[12px] text-ink-3">GitHub keeps 90 days of public activity.</p>
    </section>
  );
}

function ActivityRow({ item, login }: { item: OwnerActivity; login: string }) {
  const repo =
    item.repo.owner.toLowerCase() === login.toLowerCase() ? (
      <span className="font-medium text-ink-2">{item.repo.repo}</span>
    ) : (
      <span className="text-ink-2">
        {item.repo.owner}/<span className="font-medium">{item.repo.repo}</span>
      </span>
    );
  const { icon, title, line } = describe(item, repo);
  return (
    <Link href={item.href} className="group flex items-start gap-3 px-4 py-3 hover:bg-surface/60">
      <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-sunken text-ink-2" aria-hidden>
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-[14px] leading-snug font-medium break-words group-hover:underline">
          {title}
        </span>
        <span className="mt-0.5 block truncate text-[13px] text-ink-3">{line}</span>
      </span>
    </Link>
  );
}

const ICON = "size-4";

function plural(n: number, one: string, many: string): string {
  return `${n.toLocaleString("en")} ${n === 1 ? one : many}`;
}

/** A row's icon, its title and the line under it, which names the repository. */
function describe(item: OwnerActivity, repo: ReactNode): { icon: ReactNode; title: ReactNode; line: ReactNode } {
  switch (item.kind) {
    case "push": {
      const what =
        item.commits !== null
          ? `Pushed ${plural(item.commits, "commit", "commits")} to`
          : item.pushes > 1
            ? `Pushed ${item.pushes} times to`
            : "Pushed to";
      return {
        icon: <CommitIcon className={ICON} />,
        title: (
          <>
            {what} <span className="font-mono text-[13px]">{item.branch}</span>
          </>
        ),
        line: (
          <>
            In {repo}
            {item.message && <> · {item.message}</>}
          </>
        ),
      };
    }
    case "pr":
      return {
        icon: item.action === "merged" ? <MergeIcon className={ICON} /> : <PullRequestIcon className={ICON} />,
        title: item.title ?? `Pull request #${item.number}`,
        line: (
          <>
            {item.action === "merged" ? "Merged" : "Opened"}
            {item.title ? ` #${item.number}` : ""} in {repo}
          </>
        ),
      };
    case "release":
      return {
        icon: <TagIcon className={ICON} />,
        title: item.name ?? item.tag,
        line: (
          <>
            Released{" "}
            {item.name && item.name !== item.tag && (
              <>
                <span className="font-mono">{item.tag}</span>{" "}
              </>
            )}
            in {repo}
          </>
        ),
      };
    case "repo":
      return {
        icon: <RepoIcon className={ICON} />,
        title: `Created ${item.repo.repo}`,
        line: item.description ?? "New repository",
      };
  }
}
