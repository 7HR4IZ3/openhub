"use client";

import { GitHubLogoIcon } from "@radix-ui/react-icons";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { PageHeader } from "@/components/shell/app-shell";
import { Avatar } from "@/components/ui/avatar";
import { PostList, PostSkeletons } from "./post-list";

export function ProfileView({ login }: { login: string }) {
  const user = useQuery(api.users.byLogin, { login });
  return (
    <>
      <PageHeader>
        <h1 className="flex h-14 items-center font-serif text-[21px] font-semibold tracking-tight">
          {user?.name ?? `@${login}`}
        </h1>
      </PageHeader>
      {user === undefined ? (
        <PostSkeletons count={2} />
      ) : user === null ? (
        <div className="px-6 py-16 text-center">
          <p className="font-serif text-xl">@{login} isn&apos;t on OpenHub yet.</p>
          <a
            href={`https://github.com/${encodeURIComponent(login)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-4 inline-flex items-center gap-2 text-sm font-medium text-accent hover:underline"
          >
            <GitHubLogoIcon /> View their GitHub profile
          </a>
        </div>
      ) : (
        <>
          <section className="border-b border-line px-4 py-6">
            <Avatar src={user.avatarUrl} name={user.login} size={80} />
            <h2 className="mt-3 font-serif text-[26px] leading-tight font-semibold tracking-tight">
              {user.name ?? user.login}
            </h2>
            <p className="text-ink-3">@{user.login}</p>
            <a
              href={`https://github.com/${encodeURIComponent(user.login)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 inline-flex items-center gap-1.5 text-sm text-ink-2 hover:text-ink hover:underline"
            >
              <GitHubLogoIcon /> github.com/{user.login}
            </a>
          </section>
          <PostList
            source={{ kind: "author", authorId: user._id }}
            empty={<p className="px-4 py-12 text-center text-sm text-ink-3">No posts yet.</p>}
          />
        </>
      )}
    </>
  );
}
