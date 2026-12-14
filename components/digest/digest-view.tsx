"use client";

import { ChevronLeftIcon, ChevronRightIcon } from "@radix-ui/react-icons";
import { useQuery } from "convex/react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { api } from "@/convex/_generated/api";
import type { FunctionReturnType } from "convex/server";
import { PostCard } from "@/components/posts/post-card";
import { PostSkeletons } from "@/components/posts/post-list";
import { PageHeader } from "@/components/shell/page-header";
import { CodeIcon, HashIcon, RepoIcon } from "@/components/ui/action-icons";
import { isoWeek, weekLabel, weekRange } from "@/lib/digest";
import { parseTag, tagHref } from "@/lib/source";
import { formatCount } from "@/lib/utils";

type Digest = NonNullable<FunctionReturnType<typeof api.digest.get>>;
type Section = Digest["repos"][number];

const WEEK = 7 * 24 * 60 * 60 * 1000;

/**
 * A week of what you follow (F50): each followed repository's top posts,
 * then each followed topic's and language's, busiest first, with links to
 * the weeks either side.
 */
export function DigestView({ week }: { week: string }) {
  const range = weekRange(week);
  const digest = useQuery(api.digest.get, range ? { week } : "skip");
  const title = range ? weekLabel(range) : "Your week";
  const [now] = useState(() => Date.now());

  if (!range || digest === null) {
    return (
      <>
        <PageHeader title="Your week" back="/notifications" />
        <p className="px-4 py-10 text-center text-[15px] text-ink-2">That isn&apos;t a week.</p>
      </>
    );
  }
  const empty = digest && digest.repos.length === 0 && digest.tags.length === 0;
  const previous = isoWeek(range.start - WEEK);
  // The week after, once it has begun.
  const next = range.end <= now ? isoWeek(range.end) : null;

  return (
    <>
      <PageHeader title="Your week" subtitle={title} back="/notifications" />
      {digest === undefined ? (
        <PostSkeletons />
      ) : empty ? (
        <p className="border-b border-line px-4 py-10 text-center text-[15px] text-ink-2">
          Nothing new about the repositories, topics and languages you follow that week.
        </p>
      ) : (
        <>
          {digest.repos.map((s) => (
            <DigestSection
              key={s.key}
              section={s}
              icon={<RepoIcon className="size-4" />}
              label={`${s.repo!.owner}/${s.repo!.repo}`}
              href={`/repos/${s.repo!.owner}/${s.repo!.repo}`}
            />
          ))}
          {digest.tags.map((s) => {
            const tag = parseTag(s.key);
            return (
              <DigestSection
                key={s.key}
                section={s}
                icon={tag?.kind === "language" ? <CodeIcon className="size-4" /> : <HashIcon className="size-4" />}
                label={tag?.name ?? s.key}
                href={tagHref(s.key)}
              />
            );
          })}
        </>
      )}
      <nav aria-label="Other weeks" className="flex items-center justify-between px-4 py-4 text-[14px]">
        <Link href={`/digest/${previous}`} className="flex items-center gap-1 text-ink-2 hover:text-ink">
          <ChevronLeftIcon /> Week before
        </Link>
        {next && (
          <Link href={`/digest/${next}`} className="flex items-center gap-1 text-ink-2 hover:text-ink">
            Week after <ChevronRightIcon />
          </Link>
        )}
      </nav>
    </>
  );
}

function DigestSection({
  section,
  icon,
  label,
  href,
}: {
  section: Section;
  icon: ReactNode;
  label: string;
  href: string;
}) {
  return (
    <section className="border-b border-line">
      <h2 className="flex items-center gap-2 border-b border-line bg-surface/60 px-4 py-2.5">
        <span className="text-ink-3">{icon}</span>
        <Link href={href} className="min-w-0 truncate font-mono text-[14px] font-medium hover:underline">
          {label}
        </Link>
        <span className="ml-auto shrink-0 text-[13px] text-ink-3">
          {formatCount(section.count)}
          {section.count >= 50 ? "+" : ""} {section.count === 1 ? "post" : "posts"}
        </span>
      </h2>
      {section.posts.map((post) => (
        <PostCard key={post._id} post={post} />
      ))}
    </section>
  );
}
