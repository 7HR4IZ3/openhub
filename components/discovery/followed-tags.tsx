"use client";

import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { EyeIcon } from "@/components/ui/action-icons";
import { SectionTitle } from "@/components/ui/section-title";
import { MAX_TAG_FOLLOWS } from "@/lib/source";
import { cn } from "@/lib/utils";
import { TagChip } from "./tags";

/**
 * "Your topics" on Explore: the topics and languages you follow, as chips.
 * Nothing when signed out or following none. In the page it is one sideways
 * row on phones; in the right rail (`rail`) it wraps.
 */
export function FollowedTags({ rail = false, className }: { rail?: boolean; className?: string }) {
  const res = useQuery(api.tags.followed, { paginationOpts: { numItems: MAX_TAG_FOLLOWS, cursor: null } });
  const tags = res?.page ?? [];
  if (tags.length === 0) return null;
  const chips = tags.map((tag) => <TagChip key={tag} tag={tag} />);
  if (rail) {
    return (
      <section aria-labelledby="followed-tags-rail">
        <h2
          id="followed-tags-rail"
          className="mb-2 flex items-center gap-2 font-serif text-[19px] font-semibold tracking-tight"
        >
          <EyeIcon className="size-[18px] text-accent" />
          Your topics
        </h2>
        <div className="flex flex-wrap gap-1.5">{chips}</div>
      </section>
    );
  }
  return (
    <section aria-label="Your topics" className={cn("border-b border-line", className)}>
      <SectionTitle icon={<EyeIcon className="size-[18px]" />}>Your topics</SectionTitle>
      <div className="no-scrollbar flex gap-1.5 overflow-x-auto px-4 pb-4 sm:flex-wrap">{chips}</div>
    </section>
  );
}
