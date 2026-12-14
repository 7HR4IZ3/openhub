"use client";

import { ExternalLinkIcon } from "@radix-ui/react-icons";
import { useQuery } from "convex/react";
import Link from "next/link";
import { api } from "@/convex/_generated/api";
import { ReplyIcon, TagIcon } from "@/components/ui/action-icons";
import { releaseDiscussHref } from "@/lib/releases";
import { timeAgo } from "@/lib/utils";

/**
 * "New releases" at the top of the Following feed (F55, 8.5): up to three
 * releases from the past week of repositories you follow, each with what
 * changed since the one before, ready to discuss. Nothing when there are none.
 */
export function NewReleases() {
  const releases = useQuery(api.releases.forFollowing, {});
  if (!releases || releases.length === 0) return null;
  return (
    <section aria-labelledby="new-releases" className="border-b border-line px-4 pt-3 pb-2">
      <h2 id="new-releases" className="text-[13px] font-semibold text-ink-2">
        New releases
      </h2>
      <ul>
        {releases.map((r) => {
          const name = `${r.owner}/${r.repo}`;
          return (
            <li key={name} className="flex items-center gap-3 py-2.5">
              <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-line text-accent">
                <TagIcon className="size-[18px]" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex min-w-0 items-baseline gap-2">
                  <Link href={`/repos/${name}`} className="truncate font-mono text-[13px] text-ink-2 hover:underline">
                    {name}
                  </Link>
                  <span className="shrink-0 text-[12px] text-ink-3">{timeAgo(r.publishedAt)}</span>
                </p>
                <a
                  href={r.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-w-0 items-center gap-1.5 text-[15px] font-semibold hover:underline"
                  title="Release notes on GitHub"
                >
                  <span className="truncate">
                    {r.tag}
                    {r.name && <span className="font-normal text-ink-2"> · {r.name}</span>}
                  </span>
                  <ExternalLinkIcon className="shrink-0 text-ink-3" />
                </a>
              </div>
              <Link
                href={releaseDiscussHref(r.owner, r.repo, r.tag, r.previousTag)}
                title={r.previousTag ? `What changed since ${r.previousTag}` : "Read this release"}
                className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-line-strong bg-surface px-3 text-[13px] font-medium transition-colors hover:bg-sunken"
              >
                <ReplyIcon className="size-[15px]" />
                Discuss
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
