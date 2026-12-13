"use client";

import { lazy, type ReactNode } from "react";
import {
  BookmarkIcon,
  CalendarIcon,
  DotsHorizontalIcon,
  ExitIcon,
  GitHubLogoIcon,
  LockClosedIcon,
} from "@radix-ui/react-icons";
import { LibraryIcon, LinkIcon, PencilIcon } from "@/components/ui/action-icons";
import { Tabs } from "@/components/ui/tabs";
import { CollectionList } from "@/components/collections/collection-list";
import { PostCard } from "./post-card";
import { useMutation } from "convex/react";
import { useSeededQuery } from "@/components/data/seed";
import Link from "next/link";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import type { PostView } from "@/convex/model";
import { useSignOut, useViewer } from "@/components/shell/account";
import { PageHeader } from "@/components/shell/page-header";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { FollowButton } from "@/components/people/follow-button";
import { DeferredMenu } from "@/components/ui/deferred-menu";
import { PROFILE_MENU_TRIGGER } from "@/components/ui/menu";

const ProfileMenu = lazy(() => import("@/components/people/profile-menu"));
import { formatCount } from "@/lib/utils";
import { PostList, PostSkeletons } from "./post-list";

const joined = new Intl.DateTimeFormat("en", { month: "long", year: "numeric" });

export type ProfileTab = "posts" | "replies" | "likes" | "collections";

export function ProfileView({
  login,
  tab = "posts",
  languages,
}: {
  login: string;
  tab?: ProfileTab;
  /** Top languages from GitHub, rendered on the server (`ProfilePage`). */
  languages?: ReactNode;
}) {
  const profile = useSeededQuery(api.users.profile, { login });
  const user = profile === undefined ? undefined : (profile?.user ?? null);
  const { viewer } = useViewer();
  const signOut = useSignOut();
  const isSelf = !!user && viewer?._id === user._id;
  const base = `/u/${encodeURIComponent(user?.login ?? login)}`;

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
                    <a
                      href={`https://github.com/${encodeURIComponent(user.login)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <GitHubLogoIcon /> <span className="max-sm:sr-only">GitHub</span>
                    </a>
                  </Button>
                  {isSelf && profile && (
                    <>
                      <Button asChild variant="outline" size="sm" className="rounded-full">
                        <Link href="/settings/profile" aria-label="Edit profile" title="Edit profile">
                          <PencilIcon className="size-[15px]" />
                        </Link>
                      </Button>
                      <Button asChild variant="outline" size="sm" className="rounded-full md:hidden">
                        <Link href="/bookmarks" aria-label="Bookmarks" title="Bookmarks">
                          <BookmarkIcon />
                        </Link>
                      </Button>
                      <Button asChild variant="outline" size="sm" className="rounded-full md:hidden">
                        <Link href="/snippets" aria-label="Library" title="Library">
                          <LibraryIcon />
                        </Link>
                      </Button>
                      <Button variant="outline" size="sm" className="rounded-full" onClick={signOut}>
                        <ExitIcon /> <span className="max-sm:sr-only">Sign out</span>
                      </Button>
                    </>
                  )}
                  {profile && !isSelf && viewer && (
                    <DeferredMenu
                      menu={ProfileMenu}
                      props={{
                        userId: user._id,
                        login: user.login,
                        muted: profile.viewerMutes,
                        blocked: profile.viewerBlocks,
                      }}
                      button={(on) => (
                        <button
                          type="button"
                          className={PROFILE_MENU_TRIGGER}
                          aria-label={`More for @${user.login}`}
                          aria-haspopup="menu"
                          {...on}
                        >
                          <DotsHorizontalIcon />
                        </button>
                      )}
                    />
                  )}
                  {profile && !isSelf && !profile.viewerBlocks && !profile.blocksViewer && (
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
                  <span className="rounded bg-sunken px-1.5 py-0.5 text-[12px] font-medium text-ink-2">
                    Follows you
                  </span>
                )}
              </p>
              {profile?.bio && <p className="mt-3 max-w-[60ch] text-[15px] leading-snug text-pretty">{profile.bio}</p>}
              {profile?.showLanguages && languages}
              <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[14px] text-ink-3">
                {profile?.website && (
                  <a
                    href={profile.website}
                    target="_blank"
                    rel="nofollow ugc noopener noreferrer"
                    className="flex min-w-0 items-center gap-1.5 text-accent hover:underline"
                  >
                    <LinkIcon className="size-[15px] shrink-0" />
                    <span className="truncate">{profile.website.replace(/^https:\/\//, "")}</span>
                  </a>
                )}
                <span className="flex items-center gap-1.5">
                  <CalendarIcon /> Joined {joined.format(user.joinedAt)}
                </span>
              </p>
              {profile && (
                <p className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1 text-[14px] text-ink-3">
                  <Link href={`/u/${user.login}/following`} className="hover:underline">
                    <span className="font-semibold text-ink tabular-nums">{formatCount(profile.followingCount)}</span>{" "}
                    Following
                  </Link>
                  <Link href={`/u/${user.login}/followers`} className="hover:underline">
                    <span className="font-semibold text-ink tabular-nums">{formatCount(profile.followerCount)}</span>{" "}
                    {profile.followerCount === 1 ? "Follower" : "Followers"}
                  </Link>
                </p>
              )}
            </div>
            <Tabs
              label="Profile"
              items={[
                { key: "posts", label: "Posts", href: base, active: tab === "posts" },
                { key: "replies", label: "Replies", href: `${base}/replies`, active: tab === "replies" },
                ...(isSelf || profile?.likesPublic || tab === "likes"
                  ? [{ key: "likes", label: "Likes", href: `${base}/likes`, active: tab === "likes" }]
                  : []),
                {
                  key: "collections",
                  label: "Collections",
                  href: `${base}/collections`,
                  active: tab === "collections",
                },
              ]}
            />
          </section>
          {profile?.viewerBlocks ? (
            <Blocked userId={user._id} login={user.login} />
          ) : profile?.blocksViewer ? (
            <p className="px-6 py-16 text-center font-serif text-xl">@{user.login} blocked you.</p>
          ) : (
            <ProfileTabBody
              tab={tab}
              userId={user._id}
              login={user.login}
              isSelf={isSelf}
              pinned={profile?.pinned ?? null}
              likesPublic={profile?.likesPublic ?? false}
            />
          )}
        </>
      )}
    </>
  );
}

function ProfileTabBody({
  tab,
  userId,
  login,
  isSelf,
  pinned,
  likesPublic,
}: {
  tab: ProfileTab;
  userId: Id<"users">;
  login: string;
  isSelf: boolean;
  pinned: PostView | null;
  likesPublic: boolean;
}) {
  const quiet = (text: string) => <p className="px-4 py-12 text-center text-sm text-ink-3">{text}</p>;
  if (tab === "collections") {
    return (
      <CollectionList
        ownerId={userId}
        login={login}
        empty={quiet(isSelf ? "Collections you make public show here." : "No public collections yet.")}
      />
    );
  }
  if (tab === "likes") {
    if (!isSelf && !likesPublic) return quiet(`@${login} keeps their likes private.`);
    return (
      <PostList
        key="likes"
        source={{ kind: "liked", userId }}
        before={
          isSelf && !likesPublic ? (
            <p className="flex items-center gap-2 border-b border-line px-4 py-2.5 text-[13px] text-ink-3">
              <LockClosedIcon className="shrink-0" /> Only you can see your likes.
              <Link href="/settings/profile" className="font-medium text-accent hover:underline">
                Change
              </Link>
            </p>
          ) : undefined
        }
        empty={quiet(isSelf ? "Posts you love show here." : "No likes yet.")}
      />
    );
  }
  if (tab === "replies") {
    return <PostList key="replies" source={{ kind: "replies", authorId: userId }} empty={quiet("No replies yet.")} />;
  }
  return (
    <PostList
      key="posts"
      source={{ kind: "author", authorId: userId }}
      before={pinned ? <PostCard post={pinned} context={{ kind: "pinned" }} /> : undefined}
      exclude={pinned?._id}
      empty={quiet(isSelf ? "You haven't posted yet. Open a file and select some lines to start." : "No posts yet.")}
    />
  );
}

function Blocked({ userId, login }: { userId: Id<"users">; login: string }) {
  const unblock = useMutation(api.privacy.unblock);
  return (
    <div className="px-6 py-16 text-center">
      <p className="font-serif text-xl">You blocked @{login}</p>
      <p className="mx-auto mt-2 max-w-[42ch] text-sm text-ink-2">
        You don&apos;t see each other&apos;s posts, and neither of you can follow, reply to, quote or mention the other.
      </p>
      <Button variant="outline" className="mt-5 rounded-full" onClick={() => void unblock({ userId })}>
        Unblock
      </Button>
    </div>
  );
}
