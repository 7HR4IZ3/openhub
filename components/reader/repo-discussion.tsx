"use client";

import { usePaginatedQuery, useQuery } from "convex/react";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import { PeopleSkeleton } from "@/components/people/people-list";
import { PersonRows } from "@/components/people/person-rows";
import { PostCard } from "@/components/posts/post-card";
import { PostList, PostSkeletons } from "@/components/posts/post-list";
import { EyeIcon, ReplyIcon } from "@/components/ui/action-icons";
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
          <PersonRows entries={active.results} about="this repository" repo={`${owner}/${repo}`} />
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
          <PersonRows entries={followers.results} about="this repository" repo={`${owner}/${repo}`} />
          {followers.status === "CanLoadMore" && <ShowMore onClick={() => followers.loadMore(PAGE)} />}
        </section>
      )}
    </>
  );
}
