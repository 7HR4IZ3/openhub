"use client";

import { useState } from "react";
import { PostList } from "@/components/posts/post-list";
import { Tabs } from "@/components/ui/tabs";

export function RepoDiscussion({ owner, repo }: { owner: string; repo: string }) {
  const [tab, setTab] = useState<"posts" | "questions">("posts");
  return (
    <div>
      <h2 className="px-4 pt-3 font-serif text-[19px] font-semibold tracking-tight">Discussion</h2>
      <Tabs
        label="Discussion"
        className="border-b border-line"
        items={[
          { key: "posts", label: "Posts", active: tab === "posts", onSelect: () => setTab("posts") },
          { key: "questions", label: "Questions", active: tab === "questions", onSelect: () => setTab("questions") },
        ]}
      />
      {tab === "posts" ? (
        <PostList
          source={{ kind: "repo", owner, repo }}
          empty={
            <p className="px-4 py-8 text-sm leading-relaxed text-ink-2">
              No one has posted about {repo} yet. Open a file, click a line number, and choose{" "}
              <span className="font-medium text-ink">Discuss</span> to start.
            </p>
          }
        />
      ) : (
        <PostList
          source={{ kind: "questions", owner, repo }}
          empty={
            <p className="px-4 py-8 text-sm leading-relaxed text-ink-2">
              No questions about {repo} yet. To ask one, turn on the question mark when you write.
            </p>
          }
        />
      )}
    </div>
  );
}
