"use client";

import { useQuery } from "convex/react";
import Link from "next/link";
import { api } from "@/convex/_generated/api";
import { PostCard } from "@/components/posts/post-card";
import { PostSkeletons } from "@/components/posts/post-list";
import { TourRows } from "@/components/tours/tour-list";
import { ClockIcon, ReplyIcon, TourIcon } from "@/components/ui/action-icons";
import { SectionTitle } from "@/components/ui/section-title";
import { readerTreeUrl } from "@/lib/source";

/**
 * An owner's On OpenHub tab (F53): their repositories discussed here,
 * busiest first, public tours of them, then the newest posts about them,
 * read with the viewer's rules.
 */
export function OwnerOnOpenHub({ owner, name }: { owner: string; name: string }) {
  const data = useQuery(api.owners.discussion, { owner });
  const tours = useQuery(api.tours.forOwner, { owner });
  if (data === undefined) return <PostSkeletons count={3} />;
  if (data.repos.length === 0 && (tours?.length ?? 0) === 0) {
    return (
      <p className="mx-auto max-w-[44ch] px-6 py-14 text-center text-[15px] text-ink-2">
        No one has posted about {name}&apos;s code on OpenHub yet. Open a file, select some lines, and be the first.
      </p>
    );
  }
  return (
    <>
      {data.repos.length > 0 && (
        <section aria-labelledby="owner-discussed" className="border-b border-line">
          <SectionTitle id="owner-discussed" icon={<ReplyIcon className="size-[18px]" />}>
            Discussed here
          </SectionTitle>
          <ul className="divide-y divide-line">
            {data.repos.map((r) => {
              const [o = owner, repo = ""] = r.name.split("/");
              return (
                <li key={r.repoKey}>
                  <Link
                    href={readerTreeUrl(o, repo)}
                    className="group flex items-center justify-between gap-3 px-4 py-3 hover:bg-surface/60"
                  >
                    <span className="min-w-0 truncate text-[15px] font-semibold group-hover:underline">{repo}</span>
                    <span className="shrink-0 text-[13px] text-ink-2 tabular-nums">
                      {r.posts}
                      {data.capped ? "+" : ""} {r.posts === 1 ? "post" : "posts"}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {tours && tours.length > 0 && (
        <section aria-labelledby="owner-tours" className="border-b border-line">
          <SectionTitle id="owner-tours" icon={<TourIcon className="size-[18px]" />}>
            Tours
          </SectionTitle>
          <TourRows tours={tours} showRepo />
        </section>
      )}
      {data.posts.length > 0 && (
        <section aria-labelledby="owner-newest">
          <SectionTitle id="owner-newest" icon={<ClockIcon className="size-[18px]" />}>
            Newest posts
          </SectionTitle>
          {data.posts.map((p) => (
            <PostCard key={p._id} post={p} />
          ))}
        </section>
      )}
    </>
  );
}
