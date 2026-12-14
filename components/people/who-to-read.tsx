"use client";

import { Cross2Icon, PersonIcon } from "@radix-ui/react-icons";
import { useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { api } from "@/convex/_generated/api";
import { Avatar } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import { FollowButton } from "./follow-button";

/**
 * "Who to read": people to follow, each with one line on why, a Follow pill
 * and an × that dismisses them for good. Signed in only; nothing when there
 * is no one to suggest. `rail` is the right rail's form; otherwise it fits
 * the main column (the empty Following feed).
 */
export function WhoToRead({
  limit = 3,
  rail = false,
  className,
}: {
  limit?: number;
  rail?: boolean;
  className?: string;
}) {
  const people = useQuery(api.people.suggested, { limit });
  const dismiss = useMutation(api.people.dismiss);
  if (!people || people.length === 0) return null;
  return (
    <section aria-labelledby={rail ? "who-to-read-rail" : "who-to-read"} className={className}>
      <h2
        id={rail ? "who-to-read-rail" : "who-to-read"}
        className={cn(
          "flex items-center gap-2 font-serif text-[19px] font-semibold tracking-tight",
          rail ? "mb-1" : "px-4 pt-4 pb-1",
        )}
      >
        <PersonIcon className="size-[18px] text-accent" />
        Who to read
      </h2>
      <ul className={rail ? "-mx-2" : ""}>
        {people.map((s) => (
          <li key={s.user._id} className={cn("flex items-center gap-3 py-2.5", rail ? "px-2" : "px-4")}>
            <Link href={`/u/${s.user.login}`} className="shrink-0" tabIndex={-1} aria-hidden="true">
              <Avatar src={s.user.avatarUrl} name={s.user.login} size={40} />
            </Link>
            <Link href={`/u/${s.user.login}`} className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-semibold hover:underline">
                {s.user.name ?? s.user.login}
              </span>
              <span
                className={cn(
                  "block text-[13px] leading-snug text-ink-3",
                  rail ? "line-clamp-2 break-words" : "truncate",
                )}
              >
                {s.reason}
              </span>
            </Link>
            <FollowButton
              userId={s.user._id}
              login={s.user.login}
              following={false}
              className={rail ? "min-w-[84px] px-3.5" : undefined}
            />
            <button
              type="button"
              onClick={() => void dismiss({ userId: s.user._id })}
              aria-label={`Don't suggest @${s.user.login}`}
              title="Don't suggest"
              className="-mr-1.5 grid size-8 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-sunken hover:text-ink"
            >
              <Cross2Icon />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
