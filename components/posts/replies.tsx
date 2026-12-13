"use client";

import { ShowMore } from "@/components/ui/show-more";
import { useQuery } from "convex/react";
import { useSeededPaginatedQuery } from "@/components/data/seed";
import { REPLIES_PAGE } from "@/lib/seed-key";
import Link from "next/link";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import type { PostView } from "@/convex/model";
import { AnsweredIcon } from "@/components/ui/action-icons";
import { SignInLink, useViewer } from "@/components/shell/account";
import { formatCount } from "@/lib/utils";
import { Composer } from "./composer";
import { useLineReply } from "./line-comments";
import { PostCard, type AnswerFor } from "./post-card";
import { PostSkeletons } from "./post-list";

const PAGE = REPLIES_PAGE;

/** The reply box and the direct replies to `post`, oldest first. */
export function Replies({ post }: { post: PostView }) {
  const { results, status, loadMore } = useSeededPaginatedQuery(
    api.posts.replies,
    { postId: post._id },
    { initialNumItems: PAGE },
  );

  const accepted = post.question ? post.acceptedReplyId : null;
  // The asker can accept any direct reply as the answer.
  const answerFor = (id: Id<"posts">) =>
    post.question && post.viewerIsAuthor ? { questionId: post._id, accepted: id === accepted } : null;
  const listed = accepted ? results.filter((r) => r._id !== accepted) : results;

  return (
    <section id="reply" aria-label="Replies" className="scroll-mt-16">
      {!post.removed && <ReplyBox post={post} />}
      {accepted && <AcceptedAnswer replyId={accepted} answerFor={answerFor(accepted)} />}
      {status === "LoadingFirstPage" ? (
        <PostSkeletons count={2} />
      ) : listed.length === 0 ? (
        post.removed || accepted ? null : (
          <p className="px-4 py-10 text-center text-sm text-ink-3">No replies yet.</p>
        )
      ) : (
        <ol>
          {listed.map((reply) => (
            <li key={reply._id} className="border-b border-line">
              <div className="[&>article]:border-b-0">
                <PostCard post={reply} variant="reply" answerFor={answerFor(reply._id)} />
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
      {status === "CanLoadMore" && <ShowMore onClick={() => loadMore(PAGE)} label="Show more replies" />}
    </section>
  );
}

/** A question's accepted answer, pinned above the other replies. */
function AcceptedAnswer({ replyId, answerFor }: { replyId: Id<"posts">; answerFor: AnswerFor | null }) {
  const reply = useQuery(api.posts.get, { postId: replyId });
  if (!reply || reply.removed) return null;
  return (
    <div className="border-b border-line bg-accent-soft/40">
      <p className="flex items-center gap-1.5 px-4 pt-3 text-[13px] font-medium text-accent sm:pl-[68px]">
        <AnsweredIcon active className="size-4" /> Accepted answer
      </p>
      <div className="[&>article]:border-b-0 [&>article]:pt-2">
        <PostCard post={reply} variant="reply" answerFor={answerFor} />
      </div>
    </div>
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
