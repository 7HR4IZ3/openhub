"use client";

import * as Menu from "@radix-ui/react-dropdown-menu";
import {
  CircleBackslashIcon,
  DotsHorizontalIcon,
  ChevronRightIcon,
  Pencil1Icon,
  ExclamationTriangleIcon,
  SpeakerOffIcon,
  TrashIcon,
} from "@radix-ui/react-icons";
import { useConvexAuth, useMutation } from "convex/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import type { PostView } from "@/convex/model";
import type { ReactionCounts, ReactionKind } from "@/convex/schema";
import {
  BookmarkIcon,
  CheckIcon,
  HeartIcon,
  QuoteIcon,
  RepoIcon,
  ReplyIcon,
  RepostIcon,
  ShareIcon,
  ThreadIcon,
  AnsweredIcon,
  QuestionIcon,
  FolderIcon,
  PinIcon,
  CodeIcon,
  HashIcon,
} from "@/components/ui/action-icons";
import { MENU_CONTENT, MENU_ITEM } from "@/components/ui/menu";
import { NameDialog } from "@/components/ui/name-dialog";
import { FolderChoices } from "@/components/bookmarks/folder-choices";
import { SaveToLibrary } from "@/components/snippets/save-to-library";
import { CopyAsImage, CopyEmbedCode } from "@/components/posts/share-items";
import { useAddToCollection } from "@/components/collections/add-to-collection";
import { MAX_FOLDER_NAME, parseTag, readerTreeUrl, tagHref } from "@/lib/source";
import { Avatar } from "@/components/ui/avatar";
import { cn, formatCount, timeAgo } from "@/lib/utils";
import { ReportDialog } from "@/components/moderation/report-dialog";
import { errorMessage } from "./composer";
import { PostBody } from "./post-body";
import { PollCard } from "./poll";
import { DiffCard } from "./diff-card";
import { PostImages } from "./post-images";
import { canEdit, EditedMark, EditHistory, PostEditor } from "./edit-post";
import { ACTION_BUTTON, ACTION_COUNT, ACTION_ICON, ReactionButtons } from "./reactions";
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

  if (post.removed) return <Tombstone post={post} threaded={threaded} />;

  const timeLink = (
    <Link href={href} className="shrink-0 text-ink-3 hover:underline" title={new Date(post.createdAt).toLocaleString()}>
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
    <PostMenu post={post} detail={detail} answerFor={answerFor} onEdit={() => setEditing(true)} />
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

      {post.poll && <PollCard post={post} />}

      {post.quoted && <QuotedPost quoted={post.quoted} className="mt-3" />}
    </>
  );

  return (
    <article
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
              <Link href={`/u/${author.login}`} className="shrink-0">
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
                {questionMark}
              </div>
              <div className="flex items-center gap-1.5 text-ink-3">
                {author && <span className="truncate">@{author.login}</span>}
                {author && <span aria-hidden>·</span>}
                {timeLink}
                {post.editedAt !== null && (
                  <EditedMark editedAt={post.editedAt} open={history} onToggle={() => setHistory((h) => !h)} />
                )}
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
              {timeLink}
              {post.editedAt !== null && <EditedMark editedAt={post.editedAt} />}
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

  return (
    <div className={detail ? "mt-3 -mb-2 border-t border-line pt-1" : "mt-1.5"}>
      {/* One line: reactions and the conversation actions on the left, saving and sharing on the right.
          Buttons pad their icons by 8px; the row's -8px margins put the first and last icons on the text's edges. */}
      <div className="-mx-2 flex items-center justify-between gap-1 text-ink-3">
        <div className="flex min-w-0 items-center sm:gap-1">
          <ReactionButtons reaction={reaction} counts={counts} onReact={(k) => void choose(k)} />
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
        <div className="flex shrink-0 items-center sm:gap-1">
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

  async function toggle() {
    const next = !reposted;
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

  const item =
    "flex cursor-pointer items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium outline-none data-highlighted:bg-sunken";
  return (
    <Menu.Root>
      <Menu.Trigger className={className} aria-label={label} title="Repost">
        {content}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          align="start"
          sideOffset={2}
          className="z-50 min-w-36 rounded-lg border border-line bg-surface p-1 shadow-[0_8px_30px_rgba(0,0,0,0.08)]"
        >
          <Menu.Item onSelect={() => void toggle()} className={item}>
            <RepostIcon className="size-4" /> {reposted ? "Undo repost" : "Repost"}
          </Menu.Item>
          <Menu.Item asChild className={item}>
            <Link href={`/compose?quote=${post._id}`}>
              <QuoteIcon className="size-4" /> Quote
            </Link>
          </Menu.Item>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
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
function PostMenu({
  post,
  detail,
  answerFor,
  onEdit,
}: {
  post: PostView;
  detail: boolean;
  answerFor: AnswerFor | null;
  onEdit: () => void;
}) {
  const remove = useMutation(api.posts.remove);
  const accept = useMutation(api.posts.acceptAnswer);
  const muteUser = useMutation(api.privacy.muteUser);
  const muteRepo = useMutation(api.privacy.muteRepo);
  const block = useMutation(api.privacy.block);
  const router = useRouter();
  const [reporting, setReporting] = useState(false);
  const [newFolder, setNewFolder] = useState(false);
  // Read when the menu opens, so the Edit item shows only inside the edit window.
  const [openedAt, setOpenedAt] = useState(0);
  const createFolder = useMutation(api.bookmarks.createFolder);
  const moveBookmark = useMutation(api.bookmarks.move);
  const pin = useMutation(api.users.pin);
  const { isAuthenticated } = useConvexAuth();
  // Keeps the menu from taking focus back from the report dialog as it closes.
  const toDialog = useRef(false);
  const collections = useAddToCollection({ kind: "post", id: post._id }, () => {
    toDialog.current = true;
  });
  const collectable = !post.removed && !post.held;
  const author = post.author;
  const source = post.sources[0];
  if (!collectable && !post.viewerIsAuthor && !author && !post.viewerBookmarked && post.sources.length === 0)
    return null;
  return (
    <>
      <Menu.Root onOpenChange={(open) => open && setOpenedAt(Date.now())}>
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
            className={MENU_CONTENT}
            onCloseAutoFocus={(e) => {
              if (toDialog.current) e.preventDefault();
              toDialog.current = false;
            }}
          >
            {answerFor && !post.viewerIsAuthor && (
              <Menu.Item
                onSelect={() =>
                  void accept({ postId: answerFor.questionId, replyId: answerFor.accepted ? null : post._id })
                }
                className={MENU_ITEM}
              >
                <AnsweredIcon className="size-[15px]" /> {answerFor.accepted ? "Undo accept" : "Accept answer"}
              </Menu.Item>
            )}
            {detail && reactionTotal(post) > 0 && (
              <Menu.Item onSelect={() => router.push(`/posts/${post._id}/reactions`)} className={MENU_ITEM}>
                <HeartIcon className="size-[15px]" /> See reactions ({formatCount(reactionTotal(post))})
              </Menu.Item>
            )}
            {detail && post.quoteCount > 0 && (
              <Menu.Item onSelect={() => router.push(`/posts/${post._id}/quotes`)} className={MENU_ITEM}>
                <QuoteIcon className="size-[15px]" /> See quotes ({formatCount(post.quoteCount)})
              </Menu.Item>
            )}
            {isAuthenticated && <SaveToLibrary post={post} />}
            <CopyAsImage post={post} />
            <CopyEmbedCode post={post} />
            {isAuthenticated && collectable && collections.submenu}
            {post.viewerBookmarked && (
              <Menu.Sub>
                <Menu.SubTrigger className={MENU_ITEM}>
                  <FolderIcon className="size-[15px]" /> Move to folder
                  <ChevronRightIcon className="ml-auto text-ink-3" />
                </Menu.SubTrigger>
                <Menu.Portal>
                  <Menu.SubContent sideOffset={4} collisionPadding={8} className={MENU_CONTENT}>
                    <FolderChoices
                      postId={post._id}
                      onNew={() => {
                        toDialog.current = true;
                        setNewFolder(true);
                      }}
                    />
                  </Menu.SubContent>
                </Menu.Portal>
              </Menu.Sub>
            )}
            {post.viewerIsAuthor && collectable && !post.replyToId && (
              <Menu.Item onSelect={() => void pin({ postId: post.pinned ? null : post._id })} className={MENU_ITEM}>
                <PinIcon active={post.pinned} className="size-[15px]" />{" "}
                {post.pinned ? "Unpin from profile" : "Pin to profile"}
              </Menu.Item>
            )}
            {canEdit(post, openedAt) && (
              <Menu.Item onSelect={onEdit} className={MENU_ITEM}>
                <Pencil1Icon /> Edit post
              </Menu.Item>
            )}
            {post.viewerIsAuthor ? (
              <Menu.Item
                onSelect={async () => {
                  if (!window.confirm("Delete this post? This can't be undone.")) return;
                  await remove({ postId: post._id });
                  if (detail && post.replyCount === 0) {
                    router.push(post.replyToId ? `/posts/${post.replyToId}` : "/");
                  }
                }}
                className={cn(MENU_ITEM, "text-danger")}
              >
                <TrashIcon /> Delete post
              </Menu.Item>
            ) : (
              isAuthenticated &&
              author && (
                <>
                  <Menu.Item onSelect={() => void muteUser({ userId: author._id, muted: true })} className={MENU_ITEM}>
                    <SpeakerOffIcon /> Mute @{author.login}
                  </Menu.Item>
                  {source && (
                    <Menu.Item
                      onSelect={() => void muteRepo({ owner: source.owner, repo: source.repo, muted: true })}
                      className={MENU_ITEM}
                    >
                      <SpeakerOffIcon /> Mute {source.owner}/{source.repo}
                    </Menu.Item>
                  )}
                  <Menu.Item
                    onSelect={async () => {
                      if (!window.confirm(blockQuestion(author.login))) return;
                      await block({ userId: author._id });
                      if (detail) router.push("/");
                    }}
                    className={cn(MENU_ITEM, "text-danger")}
                  >
                    <CircleBackslashIcon /> Block @{author.login}
                  </Menu.Item>
                  <Menu.Item
                    onSelect={() => {
                      toDialog.current = true;
                      setReporting(true);
                    }}
                    className={cn(MENU_ITEM, "text-danger")}
                  >
                    <ExclamationTriangleIcon /> Report post
                  </Menu.Item>
                </>
              )
            )}
          </Menu.Content>
        </Menu.Portal>
      </Menu.Root>
      {collections.dialog}
      {newFolder && (
        <NameDialog
          title="New folder"
          action="Create and move"
          maxLength={MAX_FOLDER_NAME}
          open
          onClose={() => setNewFolder(false)}
          onSave={async (name) => {
            const folderId = await createFolder({ name });
            await moveBookmark({ postId: post._id, folderId });
          }}
        />
      )}
      {!post.viewerIsAuthor && author && (
        <ReportDialog
          target={{ kind: "post", id: post._id }}
          subject="this post"
          open={reporting}
          onClose={() => setReporting(false)}
        />
      )}
    </>
  );
}

/** Every reaction on a post, including kinds no longer offered. */
function reactionTotal(post: PostView): number {
  return Object.values(post.reactionCounts).reduce((n, c) => n + c, 0);
}

export function blockQuestion(login: string) {
  return `Block @${login}? You won't see each other's posts, and neither of you can follow, reply to, quote or mention the other.`;
}
