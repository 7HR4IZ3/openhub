"use client";

import { PostList } from "@/components/posts/post-list";

export function RepoDiscussion({ owner, repo }: { owner: string; repo: string }) {
  return (
    <div>
      <h2 className="border-b border-line px-4 py-3 font-serif text-[19px] font-semibold tracking-tight">
        Discussion
      </h2>
      <PostList
        source={{ kind: "repo", owner, repo }}
        empty={
          <p className="px-4 py-8 text-sm leading-relaxed text-ink-2">
            No one has posted about {repo} yet. Open a file, click a line number, and choose{" "}
            <span className="font-medium text-ink">Discuss</span> to start.
          </p>
        }
      />
    </div>
  );
}
