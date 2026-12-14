"use client";

import { WhoToRead } from "@/components/people/who-to-read";
import { NewReleases } from "@/components/repos/new-releases";
import { StaffPickTours } from "@/components/tours/tour-list";
import Link from "next/link";
import { SearchGlyph } from "@/components/ui/nav-icons";
import { Fragment, useEffect, useRef, useState } from "react";
import { api } from "@/convex/_generated/api";
import { useSeededQuery } from "@/components/data/seed";
import { FOR_YOU_STEP } from "@/lib/seed-key";
import { useViewer } from "@/components/shell/account";
import { PageHeader } from "@/components/shell/page-header";
import { Tabs } from "@/components/ui/tabs";
import { Wordmark } from "@/components/ui/wordmark";
import { Button } from "@/components/ui/button";
import { HomeIntro } from "./home-intro";
import { PostCard } from "./post-card";
import { PostList, PostSkeletons } from "./post-list";

type Tab = "forYou" | "following";
const KEY = "openhub.home-tab";
const STEP = FOR_YOU_STEP;
const MAX = 100;
/** For you shows the tour picks after this many posts. */
const TOURS_AFTER = 3;

/**
 * Home: "For you" for everyone, and "Following" once signed in. The last tab
 * chosen is remembered. `bucket` is the server's ranking time bucket, so the
 * feed it preloaded is the one the browser subscribes to.
 */
export function HomeFeed({ bucket }: { bucket: number }) {
  const { loading, viewer } = useViewer();
  const [tab, setTab] = useState<Tab>("forYou");

  useEffect(() => {
    // Read after mount so the server render and the first client render match.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (window.localStorage.getItem(KEY) === "following") setTab("following");
  }, []);

  const choose = (next: Tab) => {
    setTab(next);
    window.localStorage.setItem(KEY, next);
    window.scrollTo({ top: 0 });
  };
  // For you shows at once, even before sign-in is known; a remembered
  // Following tab waits for the session.
  const active: Tab | null = tab === "following" ? (viewer ? "following" : loading ? null : "forYou") : "forYou";

  return (
    <>
      <PageHeader title="Home" mobileTitle={<Wordmark />}>
        {viewer && (
          <Tabs
            label="Feeds"
            className="[&>*]:flex-1 [&>*]:justify-center"
            items={[
              {
                key: "forYou",
                label: "For you",
                active: active === "forYou",
                onSelect: () => choose("forYou"),
              },
              {
                key: "following",
                label: "Following",
                active: active === "following",
                onSelect: () => choose("following"),
              },
            ]}
          />
        )}
      </PageHeader>
      <HomeIntro />
      {active === null ? (
        <PostSkeletons />
      ) : active === "following" ? (
        <>
          <NewReleases />
          <PostList source={{ kind: "following" }} empty={<FollowingEmpty />} />
        </>
      ) : (
        <ForYou bucket={bucket} />
      )}
    </>
  );
}

function ForYou({ bucket }: { bucket: number }) {
  // One time bucket per visit keeps the order stable while reading.
  const [limit, setLimit] = useState(STEP);
  const result = useSeededQuery(api.feeds.forYou, { bucket, limit });
  // Keep showing the last page while a longer one loads.
  const [shown, setShown] = useState(result);
  if (result !== undefined && result !== shown) setShown(result);
  const sentinel = useRef<HTMLDivElement>(null);
  const canMore = shown?.hasMore === true && limit < MAX && result !== undefined;

  useEffect(() => {
    const el = sentinel.current;
    if (!el || !canMore) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setLimit((n) => Math.min(MAX, n + STEP));
      },
      { rootMargin: "600px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [canMore]);

  if (shown === undefined) return <PostSkeletons />;
  if (shown.posts.length === 0) {
    return (
      <>
        <StaffPickTours />
        <NoPosts />
      </>
    );
  }
  return (
    <div>
      {shown.posts.map((post, i) => (
        <Fragment key={post._id}>
          <PostCard post={post} />
          {/* Tours after the first few posts, or after all of them when there are fewer. */}
          {i === Math.min(TOURS_AFTER, shown.posts.length) - 1 && <StaffPickTours />}
        </Fragment>
      ))}
      <div ref={sentinel} />
      {result === undefined && <PostSkeletons count={1} />}
      {shown.hasMore && limit >= MAX && (
        <div className="flex justify-center py-6">
          <Button asChild variant="ghost" size="sm">
            <Link href="/explore">
              <SearchGlyph className="size-4" />
              Explore
            </Link>
          </Button>
        </div>
      )}
    </div>
  );
}

function NoPosts() {
  return (
    <div className="px-6 py-16 text-center">
      <p className="font-serif text-xl">No posts yet.</p>
      <p className="mx-auto mt-2 max-w-[40ch] text-sm text-ink-2">
        Open a repository, select a few lines, and start the first conversation.
      </p>
      <Link
        href="/explore"
        className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-accent hover:underline"
      >
        <SearchGlyph className="size-4" />
        Explore
      </Link>
    </div>
  );
}

function FollowingEmpty() {
  return (
    <>
      <WhoToRead limit={5} className="border-b border-line pb-2" />
      <FollowingEmptyNote />
    </>
  );
}

function FollowingEmptyNote() {
  return (
    <div className="px-6 py-16 text-center">
      <p className="font-serif text-xl">Your Following feed is empty.</p>
      <p className="mx-auto mt-2 max-w-[42ch] text-sm text-ink-2">
        Follow people, repositories and topics to see their posts here, newest first.
      </p>
      <Button asChild variant="outline" className="mt-5">
        <Link href="/explore">
          <SearchGlyph className="size-4" />
          Explore
        </Link>
      </Button>
    </div>
  );
}
