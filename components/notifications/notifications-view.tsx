"use client";

import { ShowMore } from "@/components/ui/show-more";
import { BellIcon, GitHubLogoIcon, PersonIcon } from "@radix-ui/react-icons";
import {
  AnsweredIcon,
  BookIcon,
  ChangeIcon,
  HeartIcon,
  QuoteIcon,
  ReplyIcon,
  RepoIcon,
  RepostIcon,
} from "@/components/ui/action-icons";
import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/convex/_generated/api";
import type { FunctionReturnType } from "convex/server";
import { FollowButton } from "@/components/people/follow-button";
import { PageHeader } from "@/components/shell/page-header";
import { Avatar } from "@/components/ui/avatar";
import { Tabs } from "@/components/ui/tabs";
import { weekLabel, weekRange } from "@/lib/digest";
import { timeAgo } from "@/lib/utils";

type Row = FunctionReturnType<typeof api.notifications.list>["page"][number];

const PAGE = 30;

export function NotificationsView() {
  const [mentions, setMentions] = useState(false);
  const unread = useQuery(api.notifications.unreadCount, {});
  const markAllRead = useMutation(api.notifications.markAllRead);

  // Opening the page reads everything; new ones that arrive while it is open stay marked until the next visit.
  useEffect(() => {
    void markAllRead({});
  }, [markAllRead]);

  return (
    <>
      <PageHeader
        title="Notifications"
        subtitle={unread ? `${unread} new` : undefined}
        actions={
          <Link
            href="/settings/alerts"
            aria-label="Alert settings"
            title="Alerts"
            className="grid size-9 place-items-center rounded-full text-ink-2 hover:bg-sunken hover:text-ink"
          >
            <BellIcon className="size-[18px]" />
          </Link>
        }
      >
        <Tabs
          label="Notification types"
          items={[
            { key: "all", label: "All", active: !mentions, onSelect: () => setMentions(false) },
            { key: "mentions", label: "Mentions", active: mentions, onSelect: () => setMentions(true) },
          ]}
        />
      </PageHeader>
      <NotificationList key={String(mentions)} mentions={mentions} />
    </>
  );
}

function NotificationList({ mentions }: { mentions: boolean }) {
  const { results, status, loadMore } = usePaginatedQuery(
    api.notifications.list,
    { mentions },
    { initialNumItems: PAGE },
  );
  if (status === "LoadingFirstPage") return <ListSkeleton />;
  if (results.length === 0) {
    return (
      <div className="px-6 py-16 text-center">
        <p className="font-serif text-xl">{mentions ? "No mentions yet" : "Nothing yet"}</p>
        <p className="mx-auto mt-2 max-w-[42ch] text-sm text-ink-2">
          {mentions
            ? "When someone writes @your-login in a post, it shows up here."
            : "Reactions, replies, reposts, quotes, mentions and new followers show up here."}
        </p>
      </div>
    );
  }
  return (
    <>
      <ol>
        {results.map((n) => (
          <NotificationRow key={n._id} n={n} />
        ))}
      </ol>
      {status === "CanLoadMore" && <ShowMore onClick={() => loadMore(PAGE)} />}
    </>
  );
}

const VERB: Record<Row["kind"], string> = {
  reaction: "reacted to your post",
  reply: "replied to your post",
  repost: "reposted your post",
  quote: "quoted your post",
  follow: "followed you",
  mention: "mentioned you",
  answer: "accepted your answer",
  code_changed: "",
  watch: "",
  digest: "",
  joined: "joined OpenHub",
};

/** What a code alert says, by what the check found. */
const CODE_ALERT: Record<NonNullable<Row["snippet"]>["status"], string> = {
  changed: "Code you saved changed",
  moved: "Code you saved moved",
  deleted: "The file of code you saved was deleted",
  unavailable: "Code you saved is no longer available",
};

function who(n: Row) {
  const first = n.actors[0]!;
  const name = first.name ?? first.login;
  const others = n.count - 1;
  if (others <= 0) return <strong className="font-semibold">{name}</strong>;
  if (others === 1 && n.actors[1]) {
    return (
      <>
        <strong className="font-semibold">{name}</strong> and{" "}
        <strong className="font-semibold">{n.actors[1].name ?? n.actors[1].login}</strong>
      </>
    );
  }
  return (
    <>
      <strong className="font-semibold">{name}</strong> and {others} others
    </>
  );
}

function KindIcon({ kind }: { kind: Row["kind"] }) {
  const cls = "size-[22px]";
  switch (kind) {
    case "reaction":
      return <HeartIcon className={`${cls} text-like`} />;
    case "reply":
      return <ReplyIcon className={`${cls} text-accent`} />;
    case "repost":
      return <RepostIcon className={`${cls} text-accent`} />;
    case "quote":
      return <QuoteIcon className={`${cls} text-accent`} />;
    case "follow":
      return <PersonIcon className={`${cls} text-accent`} />;
    case "mention":
      return <span className="font-mono text-[20px] leading-none font-semibold text-accent">@</span>;
    case "answer":
      return <AnsweredIcon active className={`${cls} text-accent`} />;
    case "code_changed":
      return <ChangeIcon className={`${cls} text-til`} />;
    case "watch":
      return <RepoIcon className={`${cls} text-accent`} />;
    case "digest":
      return <BookIcon className={`${cls} text-accent`} />;
    case "joined":
      return <GitHubLogoIcon className={`${cls} text-ink-2`} />;
  }
}

function NotificationRow({ n }: { n: Row }) {
  const router = useRouter();
  if (n.snippet) return <CodeAlertRow n={n} snippet={n.snippet} />;
  if (n.repo) {
    const name = `${n.repo.owner}/${n.repo.repo}`;
    return (
      <SystemRow
        n={n}
        href={`/repos/${name}`}
        text={`${n.count} new ${n.count === 1 ? "post" : "posts"} about ${name}`}
        detail="A repository you follow"
      />
    );
  }
  if (n.week) {
    const range = weekRange(n.week);
    return (
      <SystemRow
        n={n}
        href={`/digest/${n.week}`}
        text="Your week in what you follow"
        detail={range ? weekLabel(range) : n.week}
      />
    );
  }
  // A quote group is about your post; its quotes are what's new.
  const href = n.collection
    ? `/u/${n.collection.ownerLogin}/c/${n.collection.slug}`
    : n.post
      ? `/posts/${n.post._id}${n.kind === "quote" ? "/quotes" : ""}`
      : `/u/${n.actors[0]!.login}`;
  return (
    <li
      className="relative flex cursor-pointer gap-3 border-b border-line px-4 py-3.5 transition-colors hover:bg-surface/60"
      onClick={(e) => {
        if ((e.target as HTMLElement).closest("a")) return;
        router.push(href);
      }}
    >
      {!n.read && <span aria-hidden className="absolute top-0 bottom-0 left-0 w-[3px] bg-accent" />}
      <div className="flex w-10 shrink-0 justify-end pt-1">
        <KindIcon kind={n.kind} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex -space-x-1.5">
          {n.actors.map((a) => (
            <Link
              key={a._id}
              href={`/u/${a.login}`}
              className="rounded-full ring-2 ring-bg"
              title={`@${a.login}`}
              aria-label={`@${a.login}`}
            >
              <Avatar src={a.avatarUrl} name={a.login} size={30} />
            </Link>
          ))}
        </div>
        <p className="mt-2 text-[15px] leading-snug">
          <Link href={href} className="hover:underline">
            {who(n)} {VERB[n.kind]}
            {n.collection && (n.collection.isTour ? " in a tour" : " in a collection")}
          </Link>
          <span className="text-ink-3"> · {timeAgo(n.latestAt)}</span>
          {!n.read && <span className="sr-only"> (new)</span>}
        </p>
        {n.post?.excerpt && <p className="mt-1 line-clamp-2 font-serif text-[15px] text-ink-2">{n.post.excerpt}</p>}
        {n.collection && <p className="mt-1 line-clamp-2 font-serif text-[15px] text-ink-2">{n.collection.title}</p>}
        {n.kind === "joined" && <p className="mt-0.5 text-[13px] text-ink-3">You follow them on GitHub</p>}
      </div>
      {n.viewerFollows !== null && (
        <span className="self-center">
          <FollowButton userId={n.actors[0]!._id} login={n.actors[0]!.login} following={n.viewerFollows} />
        </span>
      )}
    </li>
  );
}

/** An alert from OpenHub about a saved snippet: no people, just the code it is about. */
function CodeAlertRow({ n, snippet }: { n: Row; snippet: NonNullable<Row["snippet"]> }) {
  const lines =
    snippet.startLine === snippet.endLine ? `${snippet.startLine}` : `${snippet.startLine}–${snippet.endLine}`;
  return (
    <SystemRow
      n={n}
      href={`/snippets/${snippet._id}/changes`}
      text={CODE_ALERT[snippet.status]}
      detail={`${snippet.owner}/${snippet.repo} · ${snippet.path}:${lines}`}
      mono
    />
  );
}

/** An alert from OpenHub itself: its icon, what happened, and one line of detail. */
function SystemRow({
  n,
  href,
  text,
  detail,
  mono = false,
}: {
  n: Row;
  href: string;
  text: string;
  detail: string;
  mono?: boolean;
}) {
  return (
    <li className="relative border-b border-line transition-colors hover:bg-surface/60">
      {!n.read && <span aria-hidden className="absolute top-0 bottom-0 left-0 w-[3px] bg-accent" />}
      <Link href={href} className="flex gap-3 px-4 py-3.5">
        <div className="flex w-10 shrink-0 justify-end pt-0.5">
          <KindIcon kind={n.kind} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] leading-snug">
            <span className="font-semibold">{text}</span>
            <span className="text-ink-3"> · {timeAgo(n.latestAt)}</span>
            {!n.read && <span className="sr-only"> (new)</span>}
          </p>
          <p
            className={
              mono ? "mt-1 truncate font-mono text-[13px] text-ink-2" : "mt-0.5 truncate text-[14px] text-ink-3"
            }
          >
            {detail}
          </p>
        </div>
      </Link>
    </li>
  );
}

function ListSkeleton() {
  return (
    <div aria-hidden>
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} className="flex gap-3 border-b border-line px-4 py-4">
          <div className="w-10" />
          <div className="flex-1 space-y-2.5">
            <div className="size-[30px] animate-pulse rounded-full bg-sunken" />
            <div className="h-3.5 w-2/3 animate-pulse rounded bg-sunken" />
            <div className="h-3.5 w-1/2 animate-pulse rounded bg-sunken" />
          </div>
        </div>
      ))}
    </div>
  );
}
