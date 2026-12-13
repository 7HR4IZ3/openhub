"use client";

import { useQuery } from "convex/react";
import Link from "next/link";
import { api } from "@/convex/_generated/api";
import type { PublicUser } from "@/convex/model";
import { PeopleSkeleton } from "@/components/people/people-list";
import { PostList } from "@/components/posts/post-list";
import { Avatar } from "@/components/ui/avatar";

function Nothing({ q }: { q: string }) {
  return <p className="px-4 py-12 text-center text-sm text-ink-2">Nothing matched “{q}”.</p>;
}

/** Posts and replies matching the query, most relevant first. */
export function PostResults({ q }: { q: string }) {
  return <PostList key={q} source={{ kind: "search", q }} empty={<Nothing q={q} />} />;
}

/** People matching the query by login or name. */
export function PeopleResults({ q }: { q: string }) {
  const people = useQuery(api.search.people, { q });
  if (people === undefined) return <PeopleSkeleton />;
  if (people.length === 0) return <Nothing q={q} />;
  return <PeopleRows people={people} />;
}

export function PeopleRows({ people }: { people: PublicUser[] }) {
  return (
    <ul>
      {people.map((user) => (
        <li key={user._id} className="border-b border-line">
          <Link href={`/u/${user.login}`} className="flex items-center gap-3 px-4 py-3 hover:bg-sunken/50">
            <Avatar src={user.avatarUrl} name={user.login} size={40} />
            <span className="min-w-0">
              <span className="block truncate text-[15px] font-semibold">{user.name ?? user.login}</span>
              <span className="block truncate text-[14px] text-ink-3">@{user.login}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
