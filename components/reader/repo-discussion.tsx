"use client";

import { usePaginatedQuery, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import Link from "next/link";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import { FollowButton } from "@/components/people/follow-button";
import { PeopleSkeleton } from "@/components/people/people-list";
import { PostCard } from "@/components/posts/post-card";
import { PostList, PostSkeletons } from "@/components/posts/post-list";
import { EyeIcon, ReplyIcon } from "@/components/ui/action-icons";
import { Avatar } from "@/components/ui/avatar";
import { ShowMore } from "@/components/ui/show-more";
import { Tabs } from "@/components/ui/tabs";

type Tab = "posts" | "top" | "questions" | "people";

/**
 * A repository's discussion (F39): its newest posts, the best of them
 * (Top), its questions, and the people around it.
 */
export function RepoDiscussion({ owner, repo }: { owner: string; repo: string }) {
  const [tab, setTab] = useState<Tab>("posts");
  const item = (key: Tab, label: string) => ({ key, label, active: tab === key, onSelect: () => setTab(key) });
  return (
    <div>
      <h2 className="px-4 pt-3 font-serif text-[19px] font-semibold tracking-tight">Discussion</h2>
      <Tabs
        label="Discussion"
        className="border-b border-line"
        items={[item("posts", "Posts"), item("top", "Top"), item("questions", "Questions"), item("people", "People")]}
      />
      {tab === "posts" && (
        <PostList
          source={{ kind: "repo", owner, repo }}
          empty={
            <p className="px-4 py-8 text-sm leading-relaxed text-ink-2">
              No one has posted about {repo} yet. Open a file, click a line number, and choose{" "}
              <span className="font-medium text-ink">Discuss</span> to start.
            </p>
          }
        />
      )}
      {tab === "top" && <TopPosts owner={owner} repo={repo} />}
      {tab === "questions" && (
        <PostList
          source={{ kind: "questions", owner, repo }}
          empty={
            <p className="px-4 py-8 text-sm leading-relaxed text-ink-2">
              No questions about {repo} yet. To ask one, turn on the question mark when you write.
            </p>
          }
        />
      )}
      {tab === "people" && <RepoPeople owner={owner} repo={repo} />}
    </div>
  );
}

function TopPosts({ owner, repo }: { owner: string; repo: string }) {
  const posts = useQuery(api.posts.topByRepo, { owner, repo });
  if (posts === undefined) return <PostSkeletons />;
  if (posts.length === 0) {
    return <p className="px-4 py-8 text-sm leading-relaxed text-ink-2">No one has posted about {repo} yet.</p>;
  }
  return (
    <div>
      {posts.map((post) => (
        <PostCard key={post._id} post={post} />
      ))}
    </div>
  );
}

const PAGE = 20;

/** People who post about the repository, most posts first, then its followers. */
function RepoPeople({ owner, repo }: { owner: string; repo: string }) {
  const active = usePaginatedQuery(api.repos.people, { owner, repo }, { initialNumItems: PAGE });
  const followers = usePaginatedQuery(api.repos.followers, { owner, repo }, { initialNumItems: PAGE });
  if (active.status === "LoadingFirstPage" || followers.status === "LoadingFirstPage") return <PeopleSkeleton />;
  if (active.results.length === 0 && followers.results.length === 0) {
    return <p className="px-4 py-8 text-sm leading-relaxed text-ink-2">No one posts about or follows {repo} yet.</p>;
  }
  return (
    <>
      {active.results.length > 0 && (
        <section aria-labelledby="repo-active">
          <h3 id="repo-active" className="flex items-center gap-2 px-4 pt-4 pb-1 text-[13px] font-semibold text-ink-2">
            <ReplyIcon className="size-4 text-accent" /> Posting about {repo}
          </h3>
          <PersonRows entries={active.results} />
          {active.status === "CanLoadMore" && <ShowMore onClick={() => active.loadMore(PAGE)} />}
        </section>
      )}
      {followers.results.length > 0 && (
        <section aria-labelledby="repo-followers">
          <h3
            id="repo-followers"
            className="flex items-center gap-2 px-4 pt-4 pb-1 text-[13px] font-semibold text-ink-2"
          >
            <EyeIcon className="size-4 text-accent" /> Following {repo}
          </h3>
          <PersonRows entries={followers.results} />
          {followers.status === "CanLoadMore" && <ShowMore onClick={() => followers.loadMore(PAGE)} />}
        </section>
      )}
    </>
  );
}

type Entry = FunctionReturnType<typeof api.repos.people>["page"][number];

function PersonRows({ entries }: { entries: Entry[] }) {
  return (
    <ul>
      {entries.map(({ user, posts, viewerFollows, isViewer }) => (
        <li key={user._id} className="flex items-center gap-3 border-b border-line px-4 py-3">
          <Link href={`/u/${user.login}`} className="flex min-w-0 flex-1 items-center gap-3">
            <Avatar src={user.avatarUrl} name={user.login} size={40} />
            <span className="min-w-0">
              <span className="block truncate text-[15px] font-semibold hover:underline">
                {user.name ?? user.login}
              </span>
              <span className="flex items-center gap-2 text-[14px] text-ink-3">
                <span className="truncate">@{user.login}</span>
                {posts !== null && (
                  <span
                    className="inline-flex shrink-0 items-center gap-1 text-[12px] tabular-nums"
                    title={`${posts} ${posts === 1 ? "post" : "posts"} about this repository`}
                  >
                    <ReplyIcon className="size-3.5" />
                    {posts}
                  </span>
                )}
              </span>
            </span>
          </Link>
          {!isViewer && <FollowButton userId={user._id} login={user.login} following={viewerFollows} />}
        </li>
      ))}
    </ul>
  );
}
