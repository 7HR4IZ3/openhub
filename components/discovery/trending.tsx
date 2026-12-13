"use client";

import { ChevronDownIcon } from "@radix-ui/react-icons";
import { useQuery } from "convex/react";
import Link from "next/link";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import { PostCard } from "@/components/posts/post-card";
import { ReplyIcon, RepoIcon, TrendingIcon } from "@/components/ui/action-icons";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCount } from "@/lib/utils";

const FIRST = 5;

/**
 * What's being discussed on OpenHub: the top posts of the last day, then the
 * repositories with the most discussion this week. Recomputed every 30
 * minutes for everyone; the viewer's blocks and mutes still apply.
 */
export function Trending() {
  const data = useQuery(api.trending.get, {});
  const [all, setAll] = useState(false);

  if (data === undefined) {
    return (
      <div className="space-y-3 border-b border-line px-4 py-5" aria-hidden>
        <Skeleton className="h-5 w-28" />
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-20 w-full" />
      </div>
    );
  }
  if (data.posts.length === 0 && data.repos.length === 0) return null;
  const posts = all ? data.posts : data.posts.slice(0, FIRST);

  return (
    <>
      {data.posts.length > 0 && (
        <section aria-labelledby="trending-posts" className="border-b border-line">
          <SectionTitle id="trending-posts" icon={<TrendingIcon className="size-[18px]" />}>
            Trending
          </SectionTitle>
          {posts.map((post) => (
            <PostCard key={post._id} post={post} />
          ))}
          {!all && data.posts.length > FIRST && (
            <button
              type="button"
              onClick={() => setAll(true)}
              className="flex w-full items-center justify-center gap-1 py-3 text-[14px] font-medium text-accent hover:bg-sunken/60"
              aria-label="Show more trending posts"
            >
              <ChevronDownIcon className="size-4" />
              {formatCount(data.posts.length - FIRST)}
            </button>
          )}
        </section>
      )}
      {data.repos.length > 0 && (
        <section aria-labelledby="trending-repos" className="border-b border-line pb-2">
          <SectionTitle id="trending-repos" icon={<ReplyIcon className="size-[18px]" />}>
            Most discussed
          </SectionTitle>
          <ol>
            {data.repos.map((r, i) => (
              <li key={`${r.owner}/${r.repo}`}>
                <Link
                  href={`/repos/${r.owner}/${r.repo}`}
                  className="group flex items-center gap-3 px-4 py-2.5 hover:bg-sunken/60"
                >
                  <span className="w-5 shrink-0 text-right font-mono text-[12px] text-ink-3 tabular-nums">{i + 1}</span>
                  <RepoIcon className="size-4 shrink-0 text-ink-3" />
                  <span className="min-w-0 flex-1 truncate text-[14px]">
                    <span className="text-ink-2">{r.owner}/</span>
                    <span className="font-semibold group-hover:underline">{r.repo}</span>
                  </span>
                  <span
                    className="flex shrink-0 items-center gap-1 text-[12px] text-ink-3 tabular-nums"
                    title={`${r.posts} ${r.posts === 1 ? "post" : "posts"} this week`}
                  >
                    <ReplyIcon className="size-3.5" />
                    {formatCount(r.posts)}
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        </section>
      )}
    </>
  );
}

function SectionTitle({ id, icon, children }: { id: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <h2 id={id} className="flex items-center gap-2 px-4 pt-5 pb-2 font-serif text-[19px] font-semibold tracking-tight">
      <span className="text-accent">{icon}</span>
      {children}
    </h2>
  );
}
