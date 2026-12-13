"use client";

import { useSeededQuery as useQuery } from "@/components/data/seed";
import Link from "next/link";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { PostTags } from "@/components/discovery/tags";
import { PageHeader } from "@/components/shell/page-header";
import { PostCard } from "./post-card";
import { PostSkeletons } from "./post-list";
import { LineReplyProvider } from "./line-comments";
import { Replies } from "./replies";

export function PostDetail({ postId }: { postId: string }) {
  const post = useQuery(api.posts.get, { postId });
  return (
    <>
      <PageHeader title={post?.isReply ? "Thread" : "Post"} back="/" />
      {post === undefined ? (
        <PostSkeletons count={1} />
      ) : post === null ? (
        <div className="px-6 py-16 text-center">
          <p className="font-serif text-xl">This post doesn&apos;t exist.</p>
          <p className="mt-2 text-sm text-ink-2">It may have been deleted by its author.</p>
          <Link href="/" className="mt-4 inline-block text-sm font-medium text-accent hover:underline">
            Back to Home
          </Link>
        </div>
      ) : (
        <LineReplyProvider key={post._id}>
          {post.isReply && <Ancestors postId={post._id} />}
          <PostCard post={post} variant="detail" />
          {!post.isReply && !post.removed && <PostTags postId={post._id} />}
          {!post.isReply && post.threadCount > 0 && <ThreadParts postId={post._id} />}
          <Replies key={post._id} post={post} />
        </LineReplyProvider>
      )}
    </>
  );
}

/** A thread's continuations under its first post, joined by the thread line. */
function ThreadParts({ postId }: { postId: Id<"posts"> }) {
  const parts = useQuery(api.posts.thread, { postId });
  if (parts === undefined) return <PostSkeletons count={1} />;
  return (
    <ol aria-label="Thread">
      {parts.map((p, i) => (
        <li key={p._id}>
          <PostCard post={p} variant={i < parts.length - 1 ? "ancestor" : "reply"} />
        </li>
      ))}
    </ol>
  );
}

/** The posts above a reply, joined by a thread line. */
function Ancestors({ postId }: { postId: Id<"posts"> }) {
  const chain = useQuery(api.posts.ancestors, { postId });
  if (chain === undefined) return <div className="h-20" aria-hidden />;
  const top = chain.posts[0];
  return (
    <div>
      {chain.more && top && (
        <Link
          href={`/posts/${top.replyToId}`}
          className="block px-4 pt-3 text-[14px] font-medium text-accent hover:underline"
        >
          Show earlier replies
        </Link>
      )}
      {chain.posts.map((p) => (
        <PostCard key={p._id} post={p} variant="ancestor" />
      ))}
    </div>
  );
}
