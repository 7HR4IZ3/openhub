"use client";

import { useQuery } from "convex/react";
import Link from "next/link";
import { api } from "@/convex/_generated/api";
import { FollowButton } from "@/components/people/follow-button";

/**
 * When the GitHub account has joined OpenHub: an "On OpenHub" pill to their
 * profile, and OpenHub's Follow button (F53). Nothing otherwise, or while it loads.
 */
export function OwnerMember({ login }: { login: string }) {
  const member = useQuery(api.users.member, { login });
  if (!member) return null;
  return (
    <>
      <Link
        href={`/u/${member.login}`}
        className="inline-flex h-9 shrink-0 items-center rounded-full bg-accent-soft px-3 text-[13px] font-medium text-accent transition-colors hover:bg-accent-soft/70"
      >
        On OpenHub
      </Link>
      {member.followable && (
        <FollowButton userId={member.userId} login={member.login} following={member.viewerFollows} />
      )}
    </>
  );
}
