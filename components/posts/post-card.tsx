"use client";

import { DotsHorizontalIcon } from "@radix-ui/react-icons";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { lazy, useRef, useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import type { PostView } from "@/convex/model";
import type { ReactionCounts, ReactionKind } from "@/convex/schema";
import {
  BookmarkIcon,
  CheckIcon,
  RepoIcon,
  ReplyIcon,
  RepostIcon,
  ShareIcon,
  ThreadIcon,
  AnsweredIcon,
  QuestionIcon,
  PinIcon,
  CodeIcon,
  EyeIcon,
  HashIcon,
} from "@/components/ui/action-icons";
import { RoleBadge } from "@/components/posts/role-badge";
import { parseTag, readerTreeUrl, tagHref } from "@/lib/source";
import { Avatar } from "@/components/ui/avatar";
import { DeferredMenu } from "@/components/ui/deferred-menu";
import { MENU_TRIGGER } from "@/components/ui/menu";
import { cn, formatCount, timeAgo } from "@/lib/utils";
import { useHydrated } from "@/lib/use-hydrated";
import { errorMessage } from "./composer";
import { useViewTracking } from "./view-tracking";
import { PostBody } from "./post-body";
import { PollCard } from "./poll";
import { DiffCard } from "./diff-card";
import { OriginalCard } from "./original-card";
import { PostImages } from "./post-images";
import { EditedMark, EditHistory, PostEditor } from "./edit-post";
import { ACTION_BUTTON, ACTION_COUNT, ACTION_ICON, REACTIONS, ReactionButtons, useCountsFit } from "./reactions";
import { QuotedPost } from "./quoted-post";
import { AnchorExcerpt, CommentableSources } from "./line-comments";
import { SourceCard, SourceTabs } from "./source-card";

/**
 * - `feed`: a post in a list.
 * - `detail`: the post a page is about.
 * - `ancestor`: a post above it in its thread, joined to the next by a line.
 * - `reply`: a reply under it.
 */
export type PostVariant = "feed" | "detail" | "ancestor" | "reply";

/** Why a post is in the Following feed, when it isn't from someone you follow. */
export type FeedContext =
  | { kind: "repo"; repo: string }
  | { kind: "repost"; login: string }
  | { kind: "tag"; tag: string }
  | { kind: "pinned" };

/** A reply to the viewer's own question: it can be accepted as the answer. */
export type AnswerFor = { questionId: Id<"posts">; accepted: boolean };

export function PostCard({
  post,
  variant = "feed",
  context = null,
  answerFor = null,
}: {
  post: PostView;
  variant?: PostVariant;
  context?: FeedContext | null;
  answerFor?: AnswerFor | null;
}) {
  const router = useRouter();
  const { isAuthenticated } = useConvexAuth();
  const href = `/posts/${post._id}`;
  const author = post.author;
  const name = author?.name ?? author?.login ?? "Deleted user";
  const detail = variant === "detail";
  const threaded = variant === "ancestor";
  const [editing, setEditing] = useState(false);
  const [history, setHistory] = useState(false);
  const cardRef = useRef<HTMLElement>(null);
  const hydrated = useHydrated();
  // Your own posts don't count their views (F25); the server checks again.
  useViewTracking(cardRef, post._id, !post.viewerIsAuthor && !post.removed);

  if (post.removed) return <Tombstone post={post} threaded={threaded} />;

  const timeLink = (
    <Link
      href={href}
      // A 24px hit area without moving the text.
      className="-mx-1 -my-0.5 shrink-0 px-1 py-0.5 text-ink-3 hover:underline"
      title={hydrated ? new Date(post.createdAt).toLocaleString() : undefined}
    >
      <time dateTime={new Date(post.createdAt).toISOString()} suppressHydrationWarning>
        {timeAgo(post.createdAt)}
      </time>
    </Link>
  );
  const questionMark = post.question && (
    <span
      className={cn("shrink-0", post.acceptedReplyId ? "text-accent" : "text-ink-3")}
      title={post.acceptedReplyId ? "Answered question" : "Question"}
    >
      {post.acceptedReplyId ? <AnsweredIcon active className="size-4" /> : <QuestionIcon className="size-4" />}
      <span className="sr-only">{post.acceptedReplyId ? "Answered question" : "Question"}</span>
    </span>
  );
  const menu = (isAuthenticated || detail) && (
    <PostMenuSlot post={post} detail={detail} answerFor={answerFor} onEdit={() => setEditing(true)} />
  );
  const body = (
    <>
      {post.held && (
        <p className="mt-1 rounded-md bg-sunken px-2.5 py-1.5 text-[13px] text-ink-2">
          Held for review. Only you can see this until a moderator approves it.
        </p>
      )}

      {post.isReply && (variant === "feed" || detail) && (
        <p className={cn("text-[14px] text-ink-3", detail ? "mt-3" : "mt-0.5")}>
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

      <AnchorExcerpt post={post} />

      {editing ? (
        <PostEditor post={post} onDone={() => setEditing(false)} />
      ) : (
        <PostBody text={post.body} className={detail ? "mt-3 text-[20px]" : "mt-0.5"} />
      )}
      {detail && history && <EditHistory postId={post._id} />}

      {detail ? (
        <CommentableSources post={post} />
      ) : post.sources.length > 1 ? (
        <SourceTabs sources={post.sources} className="mt-3" />
      ) : (
        post.sources.map((source, i) => <SourceCard key={i} source={source} className="mt-3" collapseAfter={14} />)
      )}

      {post.images.length > 0 && <PostImages images={post.images} className="mt-3" />}

      {post.diff && <DiffCard diff={post.diff} className="mt-3" collapseAfter={detail ? 60 : 16} />}

      {post.original && <OriginalCard original={post.original} className="mt-3" collapseAfter={detail ? 60 : 14} />}

      {post.poll && <PollCard post={post} />}

      {post.quoted && <QuotedPost quoted={post.quoted} className="mt-3" />}
    </>
  );

  return (
    <article
      ref={cardRef}
      className={cn(
        "relative px-4",
        threaded ? "pt-4 pb-1" : "border-b border-line py-4",
        !detail &&
          "cursor-pointer transition-colors hover:bg-surface/60 [&:active:not(:has(a:active,button:active))]:bg-surface/80",
      )}
      onClick={(e) => {
        if (detail) return;
        // Navigate when the card itself is clicked, not a link, button or a text selection.
        const target = e.target as HTMLElement;
        if (
          target.closest("a,button,form,dialog,[role=menu],figure,[data-quoted]") ||
          window.getSelection()?.toString()
        )
          return;
        router.push(href);
      }}
    >
      {context && <ContextLine context={context} />}
      {detail ? (
        // The post a page is about: the author on top, then everything at full width on one left edge.
        <>
          <header className="flex items-center gap-3">
            {author ? (
              <Link href={`/u/${author.login}`} className="shrink-0" tabIndex={-1} aria-hidden="true">
                <Avatar src={author.avatarUrl} name={author.login} size={44} />
              </Link>
            ) : (
              <Avatar src={null} name="?" size={44} />
            )}
            <div className="min-w-0 flex-1 text-[15px] leading-5">
              <div className="flex items-center gap-1.5">
                {author ? (
                  <Link href={`/u/${author.login}`} className="truncate font-semibold hover:underline">
                    {name}
                  </Link>
                ) : (
                  <span className="font-semibold">{name}</span>
                )}
                {post.authorRole && <RoleBadge {...post.authorRole} />}
                {questionMark}
              </div>
              <div className="flex items-center gap-1.5 text-ink-3">
                {author && <span className="truncate">@{author.login}</span>}
                {author && <span aria-hidden>·</span>}
                {timeLink}
                {post.editedAt !== null && (
                  <EditedMark editedAt={post.editedAt} open={history} onToggle={() => setHistory((h) => !h)} />
                )}
                {post.viewerIsAuthor && <ViewCount postId={post._id} place="meta" />}
              </div>
            </div>
            {menu}
          </header>
          {body}
          <PostActions post={post} href={href} detail />
        </>
      ) : (
        <div className="flex gap-3">
          <div className="flex shrink-0 flex-col items-center">
            {author ? (
              <Link href={`/u/${author.login}`} className="shrink-0" tabIndex={-1} aria-hidden="true">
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
              {post.authorRole && <RoleBadge {...post.authorRole} />}
              {author && <span className="truncate text-ink-3">@{author.login}</span>}
              <span className="text-ink-3" aria-hidden>
                ·
              </span>
              {timeLink}
              {post.editedAt !== null && <EditedMark editedAt={post.editedAt} />}
              {post.viewerIsAuthor && <ViewCount postId={post._id} place="meta" />}
              {questionMark}
              {menu}
            </header>
            {body}
            {variant === "feed" && !post.isReply && post.threadCount > 0 && (
              <Link
                href={href}
                className="mt-2 inline-flex items-center gap-1.5 text-[14px] font-medium text-accent hover:underline"
              >
                <ThreadIcon className="size-4" />
                Show this thread
              </Link>
            )}
            <PostActions post={post} href={href} detail={false} />
          </div>
        </div>
      )}
    </article>
  );
}

/**
 * A post's actions in two rows: the five reactions, aligned left; then Reply
 * and Repost on the left, Bookmark and Share on the right.
 */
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

  const icon = ACTION_ICON;
  const btn = ACTION_BUTTON;
  const rowRef = useRef<HTMLDivElement>(null);
  const startRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  // On a narrow phone with big numbers, reactions drop their counts rather than run under Bookmark.
  const countsFit = useCountsFit(
    rowRef,
    startRef,
    endRef,
    `${REACTIONS.map((r) => counts[r.kind]).join()},${post.replyCount},${post.repostCount}`,
  );

  return (
    <div className={detail ? "mt-3 -mb-2 border-t border-line pt-1" : "mt-1.5"}>
      {/* One line: reactions and the conversation actions on the left, saving and sharing on the right.
          Buttons pad their icons by 4px on phones and 8px from sm up; the row's matching negative margins put
          the first and last icons on the text's edges. */}
      <div ref={rowRef} className="-mx-1 flex items-center justify-between gap-1 text-ink-3 sm:-mx-2">
        <div ref={startRef} className="flex min-w-0 items-center sm:gap-1">
          <ReactionButtons
            reaction={reaction}
            counts={counts}
            onReact={(k) => void choose(k)}
            hideCounts={!countsFit}
          />
          <Link
            href={`${href}#reply`}
            className={cn(btn, "hover:bg-accent-soft hover:text-accent")}
            aria-label={`Reply${post.replyCount > 0 ? `, ${post.replyCount}` : ""}`}
            title="Reply"
          >
            <ReplyIcon className={icon} />
            {post.replyCount > 0 && <span className={ACTION_COUNT}>{formatCount(post.replyCount)}</span>}
          </Link>
          <RepostButton post={post} onSignIn={requireSignIn} onError={setError} />
        </div>
        <div ref={endRef} className="flex shrink-0 items-center sm:gap-1">
          {post.viewerIsAuthor && <ViewCount postId={post._id} place="row" />}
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
      </div>
      {error && (
        <p role="alert" className="mt-1 text-[12px] text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * How many times your own post was seen (F25). Only its author gets this; it shows nothing until there are views.
 * From 640px it sits in the action row; on phones that row is full, so it moves to the line with the date.
 */
function ViewCount({ postId, place }: { postId: Id<"posts">; place: "row" | "meta" }) {
  const views = useQuery(api.views.forPost, { postId });
  if (!views) return null;
  const label = `${views.toLocaleString("en-US")} ${views === 1 ? "view" : "views"}, only you can see this`;
  if (place === "meta") {
    return (
      <span className="flex shrink-0 items-center gap-1.5 text-ink-3 sm:hidden">
        <span aria-hidden>·</span>
        <span className="flex items-center gap-0.5" aria-label={label} title={label}>
          <EyeIcon className="size-4" />
          <span className="text-[13px] tabular-nums">{formatCount(views)}</span>
        </span>
      </span>
    );
  }
  return (
    <span className={cn(ACTION_BUTTON, "hidden cursor-default sm:flex")} aria-label={label} title={label}>
      <EyeIcon className={ACTION_ICON} />
      <span className={ACTION_COUNT}>{formatCount(views)}</span>
    </span>
  );
}

/**
 * Repost with its count. Signed in, it opens a two-item menu: Repost (or
 * Undo repost) and Quote, which opens the composer with this post.
 */
function RepostButton({
  post,
  onSignIn,
  onError,
}: {
  post: PostView;
  /** Sends signed-out readers to sign in; true if it did. */
  onSignIn: () => boolean;
  onError: (message: string | null) => void;
}) {
  const { isAuthenticated } = useConvexAuth();
  const setRepost = useMutation(api.social.setRepost);
  const [pending, setPending] = useState<boolean | null>(null);
  const reposted = pending ?? post.viewerReposted;
  const count = Math.max(0, post.repostCount + (reposted ? 1 : 0) - (post.viewerReposted ? 1 : 0));
  const label = `${reposted ? "Reposted" : "Repost"}${count > 0 ? `, ${count}` : ""}`;
  const className = cn(
    ACTION_BUTTON,
    "hover:bg-accent-soft hover:text-accent data-[state=open]:text-accent",
    reposted && "text-accent",
  );
  const content = (
    <>
      <RepostIcon active={reposted} className={ACTION_ICON} />
      {count > 0 && <span className={ACTION_COUNT}>{formatCount(count)}</span>}
    </>
  );

  if (!isAuthenticated) {
    return (
      <button type="button" onClick={onSignIn} className={className} aria-label={label} title="Repost">
        {content}
      </button>
    );
  }

  return (
    <DeferredMenu
      menu={RepostMenu}
      props={{ post, reposted, onToggle: (next: boolean) => void toggle(next), className, label, content }}
      button={(on) => (
        <button type="button" className={className} aria-label={label} title="Repost" aria-haspopup="menu" {...on}>
          {content}
        </button>
      )}
    />
  );

  async function toggle(next: boolean) {
    setPending(next);
    onError(null);
    try {
      await setRepost({ postId: post._id, reposted: next });
    } catch (e) {
      onError(errorMessage(e));
    } finally {
      setPending(null);
    }
  }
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
        <p className="min-w-0 flex-1 self-center rounded-md bg-sunken px-3 py-2.5 text-[14px] text-ink-2">{text}</p>
      </div>
    </article>
  );
}

function ContextLine({ context }: { context: FeedContext }) {
  if (context.kind === "pinned") {
    // A tag rather than a quiet line: the profile's pinned post leads its Posts tab.
    return (
      <p className="mb-1.5 flex items-center gap-3">
        <span className="w-10 shrink-0" aria-hidden />
        <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-[12px] font-medium text-accent">
          <PinIcon active className="size-3.5" />
          Pinned
        </span>
      </p>
    );
  }
  return (
    <p className="mb-1 flex items-center gap-3 text-[13px] font-medium text-ink-3">
      <span className="flex w-10 justify-end">
        {context.kind === "repo" ? (
          <RepoIcon className="size-4" />
        ) : context.kind === "tag" ? (
          parseTag(context.tag)?.kind === "language" ? (
            <CodeIcon className="size-4" />
          ) : (
            <HashIcon className="size-4" />
          )
        ) : (
          <RepostIcon className="size-4" />
        )}
      </span>
      {context.kind === "repo" ? (
        <Link href={readerTreeUrl(...splitRepo(context.repo))} className="truncate hover:underline">
          {context.repo}
        </Link>
      ) : context.kind === "tag" ? (
        <Link href={tagHref(context.tag)} className="truncate hover:underline">
          {parseTag(context.tag)?.name ?? context.tag}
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

/** Your post: Delete. Someone else's: mute or block its author, or mute its repository. */
/** Whether anything in the "…" menu applies to this post. */
function hasMenu(post: PostView): boolean {
  const collectable = !post.removed && !post.held;
  return collectable || post.viewerIsAuthor || !!post.author || post.viewerBookmarked || post.sources.length > 0;
}

/** The "…" menu's code loads on first hover, focus or tap; until then this is a plain button. */
const PostMenu = lazy(() => import("./post-menu"));
const RepostMenu = lazy(() => import("./repost-menu"));

function PostMenuSlot(props: { post: PostView; detail: boolean; answerFor: AnswerFor | null; onEdit: () => void }) {
  // Nothing in the menu applies (a removed post seen by someone else): no button.
  if (!hasMenu(props.post)) return null;
  return (
    <DeferredMenu
      menu={PostMenu}
      props={props}
      button={(on) => (
        <button type="button" className={MENU_TRIGGER} aria-label="Post options" aria-haspopup="menu" {...on}>
          <DotsHorizontalIcon />
        </button>
      )}
    />
  );
}

/** Every reaction on a post, including kinds no longer offered. */
export function reactionTotal(post: PostView): number {
  return Object.values(post.reactionCounts).reduce((n, c) => n + c, 0);
}

export { blockQuestion } from "./block-question";
