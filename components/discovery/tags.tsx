"use client";

import { useQuery } from "convex/react";
import Link from "next/link";
import { api } from "@/convex/_generated/api";
import { useSeededQuery } from "@/components/data/seed";
import type { Id } from "@/convex/_generated/dataModel";
import { PostList } from "@/components/posts/post-list";
import { PageHeader } from "@/components/shell/page-header";
import { TagFollowButton } from "./tag-follow-button";
import { CodeIcon, HashIcon } from "@/components/ui/action-icons";
import { parseTag, tagHref, type TagKind } from "@/lib/source";
import { cn, formatCount } from "@/lib/utils";

/** A topic's or a language's page: its posts, newest first. */
export function TagView({ kind, name }: { kind: TagKind; name: string }) {
  const tag = `${kind === "topic" ? "t" : "l"}:${name}`;
  const summary = useSeededQuery(api.tags.summary, { tag });
  const Icon = kind === "topic" ? HashIcon : CodeIcon;
  return (
    <>
      <PageHeader
        back="/explore"
        actions={<TagFollowButton tag={tag} />}
        title={
          <span className="flex min-w-0 items-center gap-1.5">
            <Icon className="size-[18px] shrink-0 text-accent" />
            <span className="truncate">{name}</span>
          </span>
        }
        subtitle={
          summary && (
            <span title="Posts in the last 30 days">
              {formatCount(summary.recent)}
              {summary.capped ? "+" : ""} {summary.recent === 1 ? "post" : "posts"} · 30d
            </span>
          )
        }
      />
      <PostList
        key={tag}
        source={{ kind: "tag", tag }}
        empty={
          <p className="px-4 py-12 text-center text-sm text-ink-3">
            No posts about <span className="font-medium text-ink-2">{name}</span> yet.
          </p>
        }
      />
    </>
  );
}

const TAG_CHIP =
  "inline-flex h-7 max-w-full shrink-0 items-center gap-1 rounded-full border border-line px-2.5 text-[12px] text-ink-2 transition-colors hover:border-accent hover:text-accent";

/** One tag as a link to its page. The language carries a code glyph, topics a hash. */
export function TagChip({ tag, className }: { tag: string; className?: string }) {
  const parsed = parseTag(tag);
  if (!parsed) return null;
  const Icon = parsed.kind === "topic" ? HashIcon : CodeIcon;
  return (
    <Link href={tagHref(tag)} className={cn(TAG_CHIP, className)}>
      <Icon className="size-3.5 shrink-0" />
      <span className="truncate">{parsed.name}</span>
    </Link>
  );
}

export function TagChips({
  tags,
  className,
  label = "Topics",
}: {
  tags: string[];
  className?: string;
  label?: string;
}) {
  if (tags.length === 0) return null;
  return (
    <ul className={cn("flex flex-wrap gap-1.5", className)} aria-label={label}>
      {tags.map((tag) => (
        <li key={tag} className="max-w-full shrink-0">
          <TagChip tag={tag} />
        </li>
      ))}
    </ul>
  );
}

/** A post's tags, under it on its own page. */
export function PostTags({ postId }: { postId: Id<"posts"> }) {
  const tags = useQuery(api.tags.forPost, { postId });
  if (!tags || tags.length === 0) return null;
  return <TagChips tags={tags} className="border-b border-line px-4 py-3" />;
}
