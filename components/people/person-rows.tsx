"use client";

import type { FunctionReturnType } from "convex/server";
import Link from "next/link";
import type { api } from "@/convex/_generated/api";
import { FollowButton } from "@/components/people/follow-button";
import { ReplyIcon } from "@/components/ui/action-icons";
import { Avatar } from "@/components/ui/avatar";

export type PersonEntry = FunctionReturnType<typeof api.repos.people>["page"][number];

/** People with a follow button, and how many posts they wrote about the subject (`about`). */
export function PersonRows({ entries, about }: { entries: PersonEntry[]; about: string }) {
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
                    title={`${posts} ${posts === 1 ? "post" : "posts"} about ${about}`}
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
