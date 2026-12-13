"use client";

import { usePaginatedQuery, useQuery } from "convex/react";
import Link from "next/link";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import type { ReactionKind } from "@/convex/schema";
import { PeopleSkeleton } from "@/components/people/people-list";
import { PageHeader } from "@/components/shell/page-header";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Tabs } from "@/components/ui/tabs";
import { cn, formatCount } from "@/lib/utils";
import { REACTIONS, reactionMeta } from "./reactions";

const PAGE = 40;

/** Who reacted to a post, with a tab per kind that has reactions. */
export function ReactorsView({ postId }: { postId: string }) {
  const post = useQuery(api.posts.get, { postId });
  const [kind, setKind] = useState<ReactionKind | null>(null);
  const back = `/posts/${postId}`;
  if (post === undefined) {
    return (
      <>
        <PageHeader title="Reactions" back={back} />
        <PeopleSkeleton />
      </>
    );
  }
  if (post === null || post.removed) {
    return (
      <>
        <PageHeader title="Reactions" back="/" />
        <p className="px-6 py-16 text-center font-serif text-xl">This post doesn&apos;t exist.</p>
      </>
    );
  }
  const used = REACTIONS.filter((r) => post.reactionCounts[r.kind] > 0);
  return (
    <>
      <PageHeader title="Reactions" back={back}>
        <Tabs
          label="Reaction kinds"
          items={[
            { key: "all", label: `All ${formatCount(post.reactionTotal)}`, active: kind === null, onSelect: () => setKind(null) },
            ...used.map((r) => ({
              key: r.kind,
              label: (
                <span className="flex items-center gap-1.5">
                  <r.Icon className={cn("size-[18px]", r.on)} />
                  <span className="sr-only">{r.label}</span>
                  {formatCount(post.reactionCounts[r.kind])}
                </span>
              ),
              active: kind === r.kind,
              onSelect: () => setKind(r.kind),
            })),
          ]}
        />
      </PageHeader>
      <Reactors key={kind ?? "all"} postId={post._id} kind={kind} />
    </>
  );
}

function Reactors({ postId, kind }: { postId: Id<"posts">; kind: ReactionKind | null }) {
  const { results, status, loadMore } = usePaginatedQuery(
    api.social.reactors,
    { postId, kind },
    { initialNumItems: PAGE },
  );
  if (status === "LoadingFirstPage") return <PeopleSkeleton />;
  if (results.length === 0) return <p className="px-4 py-12 text-center text-sm text-ink-3">No reactions yet.</p>;
  return (
    <>
      <ul>
        {results.map(({ user, kind: k }) => (
          <li key={user._id} className="border-b border-line">
            <Link href={`/u/${user.login}`} className="flex items-center gap-3 px-4 py-3 hover:bg-surface/60">
              <span className="relative">
                <Avatar src={user.avatarUrl} name={user.login} size={40} />
                <ReactionBadge kind={k} />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-[15px] font-semibold">{user.name ?? user.login}</span>
                <span className="block truncate text-[14px] text-ink-3">@{user.login}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {status === "CanLoadMore" && (
        <div className="flex justify-center py-4">
          <Button variant="ghost" size="sm" onClick={() => loadMore(PAGE)}>
            Show more
          </Button>
        </div>
      )}
    </>
  );
}

function ReactionBadge({ kind }: { kind: ReactionKind }) {
  const r = reactionMeta(kind);
  return (
    <span
      className={cn("absolute -right-1 -bottom-1 flex size-5 items-center justify-center rounded-full bg-bg", r.on)}
      title={r.label}
    >
      <r.Icon active className="size-3.5" />
    </span>
  );
}
