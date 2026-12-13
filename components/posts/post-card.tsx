"use client";

import * as Menu from "@radix-ui/react-dropdown-menu";
import { DotsHorizontalIcon, TrashIcon } from "@radix-ui/react-icons";
import { useConvexAuth, useMutation } from "convex/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import type { PostView } from "@/convex/model";
import type { ReactionCounts, ReactionKind } from "@/convex/schema";
import {
  BookmarkIcon,
  CheckIcon,
  RepoIcon,
  ReplyIcon,
  RepostIcon,
  ShareIcon,
} from "@/components/ui/action-icons";
import { readerTreeUrl } from "@/lib/source";
import { Avatar } from "@/components/ui/avatar";
import { cn, formatCount, timeAgo } from "@/lib/utils";
import { errorMessage } from "./composer";
import { PostBody } from "./post-body";
import { REACTIONS, ReactionButtons } from "./reactions";
import { SourceCard } from "./source-card";

/**
 * - `feed`: a post in a list.
 * - `detail`: the post a page is about.
 * - `ancestor`: a post above it in its thread, joined to the next by a line.
 * - `reply`: a reply under it.
 */
export type PostVariant = "feed" | "detail" | "ancestor" | "reply";

/** Why a post is in the Following feed, when it isn't from someone you follow. */
export type FeedContext = { kind: "repo"; repo: string } | { kind: "repost"; login: string };

export function PostCard({
  post,
  variant = "feed",
  context = null,
}: {
  post: PostView;
  variant?: PostVariant;
  context?: FeedContext | null;
}) {
  const router = useRouter();
  const href = `/posts/${post._id}`;
  const author = post.author;
  const name = author?.name ?? author?.login ?? "Deleted user";
  const detail = variant === "detail";
  const threaded = variant === "ancestor";

  if (post.removed) return <Tombstone post={post} threaded={threaded} />;

  return (
    <article
      className={cn(
        "relative px-4",
        threaded ? "pt-4 pb-1" : "border-b border-line py-4",
        !detail && "cursor-pointer transition-colors hover:bg-surface/60",
      )}
      onClick={(e) => {
        if (detail) return;
        // Navigate when the card itself is clicked, not a link, button or a text selection.
        const target = e.target as HTMLElement;
        if (target.closest("a,button,[role=menu],figure") || window.getSelection()?.toString()) return;
        router.push(href);
      }}
    >
      {context && <ContextLine context={context} />}
      <div className="flex gap-3">
        <div className="flex shrink-0 flex-col items-center">
          {author ? (
            <Link href={`/u/${author.login}`} className="shrink-0">
              <Avatar src={author.avatarUrl} name={author.login} size={40} />
            </Link>
          ) : (
            <Avatar src={null} name="?" size={40} />
          )}
          {threaded && <ThreadLine />}
        </div>
        <div className="min-w-0 flex-1">
          <header className="flex items-center gap-1.5 text-[15px] leading-5">
            {author ? (
              <Link href={`/u/${author.login}`} className="truncate font-semibold hover:underline">
                {name}
              </Link>
            ) : (
              <span className="font-semibold">{name}</span>
            )}
            {author && <span className="truncate text-ink-3">@{author.login}</span>}
            <span className="text-ink-3" aria-hidden>
              ·
            </span>
            <Link
              href={href}
              className="shrink-0 text-ink-3 hover:underline"
              title={new Date(post.createdAt).toLocaleString()}
            >
              <time dateTime={new Date(post.createdAt).toISOString()}>{timeAgo(post.createdAt)}</time>
            </Link>
            {post.viewerIsAuthor && <PostMenu post={post} detail={detail} />}
          </header>

          {post.isReply && (variant === "feed" || detail) && (
            <p className="mt-0.5 text-[14px] text-ink-3">
              Replying to{" "}
              {post.replyToLogin ? (
                <Link href={`/u/${post.replyToLogin}`} className="text-accent hover:underline">
                  @{post.replyToLogin}
                </Link>
              ) : (
                <Link href={`/posts/${post.replyToId}`} className="hover:underline">
                  a deleted post
                </Link>
              )}
            </p>
          )}

          <PostBody text={post.body} className={cn("mt-1", detail && "text-[20px]")} />

          {post.sources.map((source, i) => (
            <SourceCard key={i} source={source} className="mt-3" collapseAfter={detail ? 40 : 14} />
          ))}

          <PostActions post={post} href={href} detail={detail} />
        </div>
      </div>
    </article>
  );
}

function PostActions({ post, href, detail }: { post: PostView; href: string; detail: boolean }) {
  const { isAuthenticated } = useConvexAuth();
  const router = useRouter();
  const react = useMutation(api.social.react);
  const setBookmark = useMutation(api.social.setBookmark);
  const [optimistic, setOptimistic] = useState<{ reaction: ReactionKind | null; counts: ReactionCounts } | null>(null);
  const [saved, setSaved] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const reaction = optimistic ? optimistic.reaction : post.viewerReaction;
  const counts = optimistic?.counts ?? post.reactionCounts;
  const total = REACTIONS.reduce((n, r) => n + counts[r.kind], 0);
  const bookmarked = saved ?? post.viewerBookmarked;

  function requireSignIn() {
    if (isAuthenticated) return false;
    router.push(`/signin?next=${encodeURIComponent(href)}`);
    return true;
  }

  async function choose(kind: ReactionKind | null) {
    if (requireSignIn() || kind === reaction) return;
    const next = { ...counts };
    if (reaction) next[reaction] = Math.max(0, next[reaction] - 1);
    if (kind) next[kind] += 1;
    setOptimistic({ reaction: kind, counts: next });
    setError(null);
    try {
      await react({ postId: post._id, kind });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setOptimistic(null);
    }
  }

  async function share() {
    const url = new URL(href, window.location.origin).toString();
    if (navigator.share && window.matchMedia("(pointer: coarse)").matches) {
      await navigator.share({ url }).catch(() => {});
      return;
    }
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }

  const icon = "size-[18px] transition-transform group-active:scale-90";
  const btn = "group flex h-9 min-w-9 items-center justify-center gap-1 rounded-full px-1.5 transition-colors";

  return (
    <div className="mt-1.5 -ml-1.5">
      <div className="flex max-w-[460px] items-center justify-between text-ink-3">
        <Link
          href={`${href}#reply`}
          className={cn(btn, "hover:bg-accent-soft hover:text-accent")}
          aria-label={`Reply${post.replyCount > 0 ? `, ${post.replyCount}` : ""}`}
          title="Reply"
        >
          <ReplyIcon className={icon} />
          {post.replyCount > 0 && <span className="text-[13px] tabular-nums">{formatCount(post.replyCount)}</span>}
        </Link>
        <ReactionButtons reaction={reaction} counts={counts} onReact={(k) => void choose(k)} />
        <button
          type="button"
          aria-pressed={bookmarked}
          aria-label="Bookmark"
          title="Bookmark"
          onClick={async () => {
            if (requireSignIn()) return;
            setSaved(!bookmarked);
            setError(null);
            try {
              await setBookmark({ postId: post._id, saved: !bookmarked });
            } catch (e) {
              setError(errorMessage(e));
            } finally {
              setSaved(null);
            }
          }}
          className={cn(btn, "hover:bg-accent-soft hover:text-accent", bookmarked && "text-accent")}
        >
          <BookmarkIcon active={bookmarked} className={icon} />
        </button>
        <button
          type="button"
          onClick={() => void share()}
          className={cn(btn, "hover:bg-sunken hover:text-ink", copied && "text-accent")}
          aria-label={copied ? "Link copied" : "Share"}
          title="Share"
        >
          {copied ? <CheckIcon active className={icon} /> : <ShareIcon className={icon} />}
        </button>
      </div>
      {detail && total > 0 && (
        <Link
          href={`${href}/reactions`}
          className="mt-1 ml-1.5 inline-flex items-center gap-1 rounded text-[13px] text-ink-3 hover:text-ink"
          aria-label={`See who reacted (${total})`}
        >
          {REACTIONS.filter((r) => counts[r.kind] > 0).map((r) => (
            <r.Icon key={r.kind} className={cn("size-4", r.on)} />
          ))}
          <span className="ml-0.5 tabular-nums">{formatCount(total)}</span>
        </Link>
      )}
      {error && (
        <p role="alert" className="mt-1 ml-1.5 text-[12px] text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/** A deleted post that still has replies: its place in the thread stays. */
function Tombstone({ post, threaded }: { post: PostView; threaded: boolean }) {
  const text =
    post.removed === "moderator"
      ? post.viewerIsAuthor
        ? "Removed by moderators."
        : "This post was removed."
      : "This post was deleted by its author.";
  return (
    <article className={cn("relative px-4", threaded ? "pt-4 pb-1" : "border-b border-line py-4")}>
      <div className="flex gap-3">
        <div className="flex shrink-0 flex-col items-center">
          <div className="size-10 rounded-full border border-dashed border-line-strong" aria-hidden />
          {threaded && <ThreadLine />}
        </div>
        <p className="min-w-0 flex-1 self-center rounded-md bg-sunken px-3 py-2.5 text-[14px] text-ink-2">
          {text}
        </p>
      </div>
    </article>
  );
}

function ContextLine({ context }: { context: FeedContext }) {
  return (
    <p className="mb-1 flex items-center gap-3 text-[13px] font-medium text-ink-3">
      <span className="flex w-10 justify-end">
        {context.kind === "repo" ? <RepoIcon className="size-4" /> : <RepostIcon className="size-4" />}
      </span>
      {context.kind === "repo" ? (
        <Link href={readerTreeUrl(...splitRepo(context.repo))} className="truncate hover:underline">
          {context.repo}
        </Link>
      ) : (
        <Link href={`/u/${context.login}`} className="truncate hover:underline">
          <span className="sr-only">Reposted by </span>@{context.login}
        </Link>
      )}
    </p>
  );
}

function splitRepo(full: string): [string, string] {
  const [owner = "", repo = ""] = full.split("/");
  return [owner, repo];
}

function ThreadLine() {
  return <span aria-hidden className="mt-1 w-0.5 flex-1 rounded-full bg-line-strong" />;
}

function PostMenu({ post, detail }: { post: PostView; detail: boolean }) {
  const remove = useMutation(api.posts.remove);
  const router = useRouter();
  return (
    <Menu.Root>
      <Menu.Trigger
        className="ml-auto rounded-full p-1.5 text-ink-3 hover:bg-sunken hover:text-ink"
        aria-label="Post options"
      >
        <DotsHorizontalIcon />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          align="end"
          sideOffset={4}
          className="z-50 min-w-44 rounded-lg border border-line bg-surface p-1 shadow-[0_8px_30px_rgba(0,0,0,0.08)]"
        >
          <Menu.Item
            onSelect={async () => {
              if (!window.confirm("Delete this post? This can't be undone.")) return;
              await remove({ postId: post._id });
              if (detail && post.replyCount === 0) {
                router.push(post.replyToId ? `/posts/${post.replyToId}` : "/");
              }
            }}
            className="flex cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-sm text-danger outline-none data-highlighted:bg-sunken"
          >
            <TrashIcon /> Delete post
          </Menu.Item>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
