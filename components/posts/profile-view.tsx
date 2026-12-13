"use client";

import { BookmarkIcon, CalendarIcon, ExitIcon, GitHubLogoIcon } from "@radix-ui/react-icons";
import { useQuery } from "convex/react";
import Link from "next/link";
import { api } from "@/convex/_generated/api";
import { useSignOut, useViewer } from "@/components/shell/account";
import { PageHeader } from "@/components/shell/page-header";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { FollowButton } from "@/components/people/follow-button";
import { formatCount } from "@/lib/utils";
import { PostList, PostSkeletons } from "./post-list";

const joined = new Intl.DateTimeFormat("en", { month: "long", year: "numeric" });

export function ProfileView({ login }: { login: string }) {
  const profile = useQuery(api.users.profile, { login });
  const user = profile === undefined ? undefined : (profile?.user ?? null);
  const { viewer } = useViewer();
  const signOut = useSignOut();
  const isSelf = !!user && viewer?._id === user._id;

  return (
    <>
      <PageHeader title={user?.name ?? `@${login}`} subtitle={user ? `@${user.login}` : undefined} back="/" />
      {user === undefined ? (
        <>
          <div className="h-28 bg-sunken sm:h-36" />
          <div className="border-b border-line px-4 pb-5">
            <Skeleton className="relative -mt-10 size-20 rounded-full ring-4 ring-bg" />
            <Skeleton className="mt-3 h-6 w-40" />
            <Skeleton className="mt-2 h-4 w-24" />
          </div>
          <PostSkeletons count={2} />
        </>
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
          <section className="border-b border-line">
            {/* A quiet banner: the user's avatar, blown up and blurred into a wash. */}
            <div className="relative h-28 overflow-hidden bg-sunken sm:h-36" aria-hidden>
              {user.avatarUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={`${user.avatarUrl}${user.avatarUrl.includes("?") ? "&" : "?"}s=64`}
                  alt=""
                  className="absolute inset-0 size-full scale-125 object-cover opacity-45 blur-2xl saturate-150"
                />
              )}
            </div>
            <div className="px-4 pb-5">
              <div className="flex items-end justify-between gap-3">
                <Avatar
                  src={user.avatarUrl}
                  name={user.login}
                  size={88}
                  className="relative -mt-11 shrink-0 ring-4 ring-bg sm:-mt-12"
                />
                <div className="flex gap-2 pt-3">
                  <Button asChild variant="outline" size="sm" className="rounded-full">
                    <a href={`https://github.com/${encodeURIComponent(user.login)}`} target="_blank" rel="noopener noreferrer">
                      <GitHubLogoIcon /> GitHub
                    </a>
                  </Button>
                  {isSelf && (
                    <>
                      <Button asChild variant="outline" size="sm" className="rounded-full md:hidden">
                        <Link href="/bookmarks" aria-label="Bookmarks">
                          <BookmarkIcon />
                        </Link>
                      </Button>
                      <Button variant="outline" size="sm" className="rounded-full" onClick={signOut}>
                        <ExitIcon /> Sign out
                      </Button>
                    </>
                  )}
                  {profile && !isSelf && (
                    <FollowButton userId={user._id} login={user.login} following={profile.viewerFollows} />
                  )}
                </div>
              </div>
              <h2 className="mt-3 font-serif text-[26px] leading-tight font-semibold tracking-tight">
                {user.name ?? user.login}
              </h2>
              <p className="flex items-center gap-2 text-[15px] text-ink-3">
                @{user.login}
                {profile?.followsViewer && (
                  <span className="rounded bg-sunken px-1.5 py-0.5 text-[12px] font-medium text-ink-2">Follows you</span>
                )}
              </p>
              <p className="mt-3 flex items-center gap-1.5 text-[14px] text-ink-3">
                <CalendarIcon /> Joined {joined.format(user.joinedAt)}
              </p>
              {profile && (
                <p className="mt-2.5 flex gap-5 text-[14px] text-ink-3">
                  <Link href={`/u/${user.login}/following`} className="hover:underline">
                    <span className="font-semibold text-ink tabular-nums">{formatCount(profile.followingCount)}</span> Following
                  </Link>
                  <Link href={`/u/${user.login}/followers`} className="hover:underline">
                    <span className="font-semibold text-ink tabular-nums">{formatCount(profile.followerCount)}</span>{" "}
                    {profile.followerCount === 1 ? "Follower" : "Followers"}
                  </Link>
                </p>
              )}
            </div>
            <div className="flex px-4" role="presentation">
              <span className="relative py-3 text-[15px] font-semibold">
                Posts
                <span className="absolute inset-x-0 bottom-0 h-[3px] rounded-full bg-accent" aria-hidden />
              </span>
            </div>
          </section>
          <PostList
            source={{ kind: "author", authorId: user._id }}
            empty={
              <p className="px-4 py-12 text-center text-sm text-ink-3">
                {isSelf ? "You haven't posted yet. Open a file and select some lines to start." : "No posts yet."}
              </p>
            }
          />
        </>
      )}
    </>
  );
}
