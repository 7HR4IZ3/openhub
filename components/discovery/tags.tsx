"use client";

import { useQuery } from "convex/react";
import Link from "next/link";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import { useSeededQuery } from "@/components/data/seed";
import type { Id } from "@/convex/_generated/dataModel";
import { PostList } from "@/components/posts/post-list";
import { PageHeader } from "@/components/shell/page-header";
import { TagFollowButton } from "./tag-follow-button";
import { CodeIcon, HashIcon, ReplyIcon, RepoIcon } from "@/components/ui/action-icons";
import { Tabs } from "@/components/ui/tabs";
import { PostCard } from "@/components/posts/post-card";
import { PostSkeletons } from "@/components/posts/post-list";
import { PeopleSkeleton } from "@/components/people/people-list";
import { PersonRows } from "@/components/people/person-rows";
import { parseTag, readerTreeUrl, tagHref, type TagKind } from "@/lib/source";
import { cn, formatCount } from "@/lib/utils";

type TagTab = "latest" | "top" | "repos" | "people";

/**
 * A topic's or a language's page (F36): its newest posts, the best of the
 * last 30 days (Top), the repositories most discussed under it, and the
 * people who post about it most. The three ranked lists refresh hourly.
 */
export function TagView({ kind, name }: { kind: TagKind; name: string }) {
  const tag = `${kind === "topic" ? "t" : "l"}:${name}`;
  const summary = useSeededQuery(api.tags.summary, { tag });
  const [tab, setTab] = useState<TagTab>("latest");
  const item = (key: TagTab, label: string) => ({ key, label, active: tab === key, onSelect: () => setTab(key) });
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
      <Tabs
        label={name}
        className="border-b border-line"
        items={[item("latest", "Latest"), item("top", "Top"), item("repos", "Repositories"), item("people", "People")]}
      />
      {tab === "latest" && (
        <PostList
          key={tag}
          source={{ kind: "tag", tag }}
          empty={
            <p className="px-4 py-12 text-center text-sm text-ink-3">
              No posts about <span className="font-medium text-ink-2">{name}</span> yet.
            </p>
          }
        />
      )}
      {tab === "top" && <TagTop tag={tag} name={name} />}
      {tab === "repos" && <TagRepos tag={tag} name={name} />}
      {tab === "people" && <TagPeople tag={tag} name={name} />}
    </>
  );
}

function Quiet({ children }: { children: React.ReactNode }) {
  return <p className="px-4 py-12 text-center text-sm leading-relaxed text-ink-3">{children}</p>;
}

/** The lists are ranked hourly, so a new tag's first posts reach them within the hour. */
const RANKED_NOTE = "Ranked every hour from the last 30 days.";

function TagTop({ tag, name }: { tag: string; name: string }) {
  const posts = useQuery(api.tags.top, { tag });
  if (posts === undefined) return <PostSkeletons />;
  if (posts.length === 0)
    return (
      <Quiet>
        No top posts about {name} yet. {RANKED_NOTE}
      </Quiet>
    );
  return (
    <div>
      {posts.map((post) => (
        <PostCard key={post._id} post={post} />
      ))}
    </div>
  );
}

function TagRepos({ tag, name }: { tag: string; name: string }) {
  const repos = useQuery(api.tags.repos, { tag });
  if (repos === undefined) return <PeopleSkeleton />;
  if (repos.length === 0)
    return (
      <Quiet>
        No repositories discussed under {name} yet. {RANKED_NOTE}
      </Quiet>
    );
  return (
    <ol className="py-1">
      {repos.map((r, i) => (
        <li key={`${r.owner}/${r.repo}`}>
          <Link
            href={readerTreeUrl(r.owner, r.repo)}
            className="group flex items-center gap-3 px-4 py-3 hover:bg-sunken/60"
          >
            <span className="w-5 shrink-0 text-right font-mono text-[12px] text-ink-3 tabular-nums">{i + 1}</span>
            <RepoIcon className="size-4 shrink-0 text-ink-3" />
            <span className="min-w-0 flex-1 truncate text-[15px]">
              <span className="text-ink-2">{r.owner}/</span>
              <span className="font-semibold group-hover:underline">{r.repo}</span>
            </span>
            <span
              className="flex shrink-0 items-center gap-1 text-[12px] text-ink-3 tabular-nums"
              title={`${r.posts} ${r.posts === 1 ? "post" : "posts"} about ${name} in 30 days`}
            >
              <ReplyIcon className="size-3.5" />
              {formatCount(r.posts)}
            </span>
          </Link>
        </li>
      ))}
    </ol>
  );
}

function TagPeople({ tag, name }: { tag: string; name: string }) {
  const people = useQuery(api.tags.people, { tag });
  if (people === undefined) return <PeopleSkeleton />;
  if (people.length === 0)
    return (
      <Quiet>
        No one has posted about {name} yet. {RANKED_NOTE}
      </Quiet>
    );
  return <PersonRows entries={people} about={name} />;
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
