"use client";

import { TrashIcon } from "@radix-ui/react-icons";
import { useMutation, usePaginatedQuery } from "convex/react";
import Link from "next/link";
import { useId, useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { SignInLink, useViewer } from "@/components/shell/account";
import { timeAgo } from "@/lib/utils";
import { errorMessage } from "./composer";
import { PostBody } from "./post-body";

export function Comments({ postId }: { postId: Id<"posts"> }) {
  const { results, status, loadMore } = usePaginatedQuery(
    api.social.comments,
    { postId },
    { initialNumItems: 50 },
  );
  const remove = useMutation(api.social.removeComment);

  return (
    <section id="comments" aria-label="Comments" className="scroll-mt-16">
      <CommentForm postId={postId} />
      {status === "LoadingFirstPage" ? (
        <div className="h-24" aria-hidden />
      ) : results.length === 0 ? (
        <p className="px-4 py-10 text-center text-sm text-ink-3">No comments yet.</p>
      ) : (
        <ol>
          {results.map((c) => (
            <li key={c._id} className="flex gap-3 border-b border-line px-4 py-4">
              {c.author ? (
                <Link href={`/u/${c.author.login}`} className="shrink-0">
                  <Avatar src={c.author.avatarUrl} name={c.author.login} size={32} />
                </Link>
              ) : (
                <Avatar src={null} name="?" size={32} />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-[14px]">
                  {c.author ? (
                    <Link href={`/u/${c.author.login}`} className="truncate font-semibold hover:underline">
                      {c.author.name ?? c.author.login}
                    </Link>
                  ) : (
                    <span className="font-semibold">Deleted user</span>
                  )}
                  <span className="text-ink-3">· {timeAgo(c._creationTime)}</span>
                  {c.viewerIsAuthor && (
                    <button
                      type="button"
                      className="ml-auto rounded p-1 text-ink-3 hover:bg-sunken hover:text-danger"
                      aria-label="Delete comment"
                      onClick={() => {
                        if (window.confirm("Delete this comment?")) void remove({ commentId: c._id });
                      }}
                    >
                      <TrashIcon />
                    </button>
                  )}
                </div>
                <PostBody text={c.body} className="mt-0.5 text-[16px]" />
              </div>
            </li>
          ))}
        </ol>
      )}
      {status === "CanLoadMore" && (
        <div className="flex justify-center py-4">
          <Button variant="ghost" size="sm" onClick={() => loadMore(50)}>
            Show more comments
          </Button>
        </div>
      )}
    </section>
  );
}

function CommentForm({ postId }: { postId: Id<"posts"> }) {
  const { loading, viewer } = useViewer();
  const add = useMutation(api.social.addComment);
  const [body, setBody] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = useId();

  if (loading) return <div className="h-20 border-b border-line" aria-hidden />;
  if (!viewer) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-4">
        <p className="text-sm text-ink-2">Sign in to join the conversation.</p>
        <SignInLink />
      </div>
    );
  }

  async function submit() {
    if (!body.trim() || pending) return;
    setPending(true);
    setError(null);
    try {
      await add({ postId, body });
      setBody("");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      className="flex gap-3 border-b border-line px-4 py-3"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <Avatar src={viewer.avatarUrl} name={viewer.login} size={32} className="mt-1" />
      <div className="min-w-0 flex-1">
        <label htmlFor={id} className="sr-only">
          Write a comment
        </label>
        <textarea
          id={id}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              void submit();
            }
          }}
          rows={2}
          maxLength={2000}
          placeholder="Add a comment"
          className="block w-full resize-y bg-transparent py-1.5 font-serif text-[17px] placeholder:text-ink-3 focus:outline-none"
        />
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <div className="flex justify-end">
          <Button type="submit" size="sm" disabled={!body.trim() || pending}>
            {pending ? "Sending…" : "Reply"}
          </Button>
        </div>
      </div>
    </form>
  );
}
