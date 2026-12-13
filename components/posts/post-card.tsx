"use client";

import * as Menu from "@radix-ui/react-dropdown-menu";
import {
  ChatBubbleIcon,
  DotsHorizontalIcon,
  HeartFilledIcon,
  HeartIcon,
  Link2Icon,
  TrashIcon,
} from "@radix-ui/react-icons";
import { useConvexAuth, useMutation } from "convex/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import type { PostView } from "@/convex/model";
import { Avatar } from "@/components/ui/avatar";
import { cn, formatCount, timeAgo } from "@/lib/utils";
import { PostBody } from "./post-body";
import { SourceCard } from "./source-card";

export function PostCard({ post, detail = false }: { post: PostView; detail?: boolean }) {
  const router = useRouter();
  const href = `/posts/${post._id}`;
  const author = post.author;
  const name = author?.name ?? author?.login ?? "Deleted user";

  return (
    <article
      className={cn(
        "relative border-b border-line px-4 py-4",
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
      <div className="flex gap-3">
        {author ? (
          <Link href={`/u/${author.login}`} className="shrink-0">
            <Avatar src={author.avatarUrl} name={author.login} size={40} />
          </Link>
        ) : (
          <Avatar src={null} name="?" size={40} />
        )}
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
              title={new Date(post._creationTime).toLocaleString()}
            >
              <time dateTime={new Date(post._creationTime).toISOString()}>{timeAgo(post._creationTime)}</time>
            </Link>
            {post.viewerIsAuthor && <PostMenu postId={post._id} detail={detail} />}
          </header>

          <PostBody text={post.body} className={cn("mt-1", detail && "text-[20px]")} />

          {post.source && <SourceCard source={post.source} className="mt-3" collapseAfter={detail ? 40 : 14} />}

          <PostActions post={post} href={href} />
        </div>
      </div>
    </article>
  );
}

function PostActions({ post, href }: { post: PostView; href: string }) {
  const { isAuthenticated } = useConvexAuth();
  const router = useRouter();
  const toggle = useMutation(api.social.toggleLike);
  const [optimistic, setOptimistic] = useState<{ liked: boolean; count: number } | null>(null);
  const [copied, setCopied] = useState(false);
  const liked = optimistic?.liked ?? post.viewerHasLiked;
  const likeCount = optimistic?.count ?? post.likeCount;

  return (
    <div className="-ml-2 mt-2 flex items-center gap-1 text-[13px] text-ink-3">
      <Link
        href={`${href}#comments`}
        className="flex h-9 items-center gap-1.5 rounded-full px-2 hover:bg-accent-soft hover:text-accent"
        aria-label={`${post.commentCount} comments`}
      >
        <ChatBubbleIcon />
        <span className="tabular-nums">{post.commentCount > 0 ? formatCount(post.commentCount) : ""}</span>
      </Link>
      <button
        type="button"
        aria-pressed={liked}
        aria-label={liked ? "Unlike" : "Like"}
        onClick={async () => {
          if (!isAuthenticated) {
            router.push(`/signin?next=${encodeURIComponent(href)}`);
            return;
          }
          const next = { liked: !liked, count: likeCount + (liked ? -1 : 1) };
          setOptimistic(next);
          try {
            await toggle({ postId: post._id });
          } finally {
            setOptimistic(null);
          }
        }}
        className={cn(
          "flex h-9 items-center gap-1.5 rounded-full px-2 hover:bg-like/10 hover:text-like",
          liked && "text-like",
        )}
      >
        {liked ? <HeartFilledIcon /> : <HeartIcon />}
        <span className="tabular-nums">{likeCount > 0 ? formatCount(likeCount) : ""}</span>
      </button>
      <button
        type="button"
        onClick={async () => {
          await navigator.clipboard.writeText(new URL(href, window.location.origin).toString());
          setCopied(true);
          setTimeout(() => setCopied(false), 1600);
        }}
        className="flex h-9 items-center gap-1.5 rounded-full px-2 hover:bg-sunken hover:text-ink"
        aria-label="Copy link to post"
      >
        <Link2Icon />
        <span aria-live="polite">{copied ? "Copied" : ""}</span>
      </button>
    </div>
  );
}

function PostMenu({ postId, detail }: { postId: PostView["_id"]; detail: boolean }) {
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
              await remove({ postId });
              if (detail) router.push("/");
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
