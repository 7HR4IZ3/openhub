"use client";

import { usePaginatedQuery } from "convex/react";
import Link from "next/link";
import { api } from "@/convex/_generated/api";
import type { PostView } from "@/convex/model";
import { Button } from "@/components/ui/button";
import { SignInLink, useViewer } from "@/components/shell/account";
import { formatCount } from "@/lib/utils";
import { Composer } from "./composer";
import { useLineReply } from "./line-comments";
import { PostCard } from "./post-card";
import { PostSkeletons } from "./post-list";

const PAGE = 30;

/** The reply box and the direct replies to `post`, oldest first. */
export function Replies({ post }: { post: PostView }) {
  const { results, status, loadMore } = usePaginatedQuery(
    api.posts.replies,
    { postId: post._id },
    { initialNumItems: PAGE },
  );

  return (
    <section id="reply" aria-label="Replies" className="scroll-mt-16">
      {!post.removed && <ReplyBox post={post} />}
      {status === "LoadingFirstPage" ? (
        <PostSkeletons count={2} />
      ) : results.length === 0 ? (
        post.removed ? null : <p className="px-4 py-10 text-center text-sm text-ink-3">No replies yet.</p>
      ) : (
        <ol>
          {results.map((reply) => (
            <li key={reply._id} className="border-b border-line">
              <div className="[&>article]:border-b-0">
                <PostCard post={reply} variant="reply" />
              </div>
              {reply.replyCount > 0 && (
                <Link
                  href={`/posts/${reply._id}`}
                  className="-mt-3 mb-2 ml-[64px] inline-block rounded px-1 py-1 text-[14px] font-medium text-accent hover:underline"
                >
                  Show {formatCount(reply.replyCount)} {reply.replyCount === 1 ? "reply" : "replies"}
                </Link>
              )}
            </li>
          ))}
        </ol>
      )}
      {status === "CanLoadMore" && (
        <div className="flex justify-center py-4">
          <Button variant="ghost" size="sm" onClick={() => loadMore(PAGE)}>
            Show more replies
          </Button>
        </div>
      )}
    </section>
  );
}

function ReplyBox({ post }: { post: PostView }) {
  const lineReply = useLineReply();
  const { loading, viewer } = useViewer();
  if (loading) return <div className="h-24 border-b border-line" aria-hidden />;
  if (!viewer) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-4">
        <p className="text-sm text-ink-2">Sign in to join the conversation.</p>
        <SignInLink />
      </div>
    );
  }
  if (viewer.suspended) {
    return (
      <p className="border-b border-line px-4 py-4 text-sm text-ink-2">
        Your account is suspended, so you can&apos;t reply.
      </p>
    );
  }
  return (
    <div className="border-b border-line px-4 py-3">
      {post.author && (
        <p className="mb-1 text-[13px] text-ink-3 sm:ml-[52px]">
          Replying to <span className="text-accent">@{post.author.login}</span>
        </p>
      )}
      <Composer
        replyToId={post._id}
        compact
        placeholder={lineReply?.anchor ? "Reply about these lines" : "Post your reply"}
        anchor={lineReply?.anchor ?? null}
        onClearAnchor={() => lineReply?.setAnchor(null)}
        onPosted={() => lineReply?.setAnchor(null)}
      />
    </div>
  );
}
