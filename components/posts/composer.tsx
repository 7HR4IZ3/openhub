"use client";

import { useAction, useMutation } from "convex/react";
import { ConvexError } from "convex/values";
import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useViewer } from "@/components/shell/account";

const MAX = 4000;

export type ComposerSource = {
  owner: string;
  repo: string;
  commitSha: string;
  ref: string | null;
  path: string;
  startLine: number;
  endLine: number;
};

export function errorMessage(e: unknown): string {
  if (e instanceof ConvexError && typeof e.data === "string") return e.data;
  return "Something went wrong. Try again.";
}

/**
 * Writes a post. With `source`, the server re-reads those exact lines from
 * GitHub at the pinned commit and stores them with the post.
 */
export function Composer({
  source,
  replyToId = null,
  quoteOfId = null,
  placeholder,
  autoFocus,
  compact,
  onPosted,
  attachment,
}: {
  source?: ComposerSource;
  /** Publish as a reply to this post. */
  replyToId?: Id<"posts"> | null;
  /** Publish as a quote of this post. */
  quoteOfId?: Id<"posts"> | null;
  placeholder?: string;
  autoFocus?: boolean;
  compact?: boolean;
  onPosted?: (id: string) => void;
  /** Shown under the text, such as the post being quoted. */
  attachment?: React.ReactNode;
}) {
  const { viewer } = useViewer();
  const createText = useMutation(api.posts.createText);
  const reply = useMutation(api.posts.reply);
  const publish = useAction(api.posts.publishWithSource);
  const router = useRouter();
  const [body, setBody] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLTextAreaElement>(null);
  const id = useId();

  const remaining = MAX - body.length;
  const canPost = body.trim().length > 0 && remaining >= 0 && !pending;

  async function submit() {
    if (!canPost) return;
    setPending(true);
    setError(null);
    try {
      const postId = source
        ? await publish({ body, ...source, replyToId, quoteOfId })
        : replyToId
          ? await reply({ postId: replyToId, body })
          : await createText({ body, quoteOfId });
      setBody("");
      if (ref.current) ref.current.style.height = "";
      if (onPosted) onPosted(postId);
      else router.push(`/posts/${postId}`);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      className="flex gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      {viewer && <Avatar src={viewer.avatarUrl} name={viewer.login} size={40} className="max-sm:hidden" />}
      <div className="min-w-0 flex-1">
        <label htmlFor={id} className="sr-only">
          {source
            ? "What do you want to say about this code?"
            : replyToId
              ? "Write a reply"
              : quoteOfId
                ? "Add a comment"
                : "Write a post"}
        </label>
        <textarea
          id={id}
          ref={ref}
          value={body}
          autoFocus={autoFocus}
          onChange={(e) => {
            setBody(e.target.value);
            const el = e.target;
            el.style.height = "auto";
            el.style.height = `${el.scrollHeight}px`;
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              void submit();
            }
          }}
          rows={compact ? 2 : 4}
          placeholder={
            placeholder ??
            (source ? "What's interesting about this code?" : quoteOfId ? "Add a comment" : "What are you reading?")
          }
          className="block w-full resize-none bg-transparent py-2 font-serif text-[19px] leading-relaxed placeholder:text-ink-3 focus:outline-none"
        />
        {attachment && <div className="mb-3">{attachment}</div>}
        {error && (
          <p role="alert" className="mt-1 text-sm text-danger">
            {error}
          </p>
        )}
        <div className="mt-2 flex items-center justify-between gap-3 border-t border-line pt-3">
          <p className="text-xs text-ink-3 max-sm:hidden">Markdown works. ⌘/Ctrl + Enter to post.</p>
          <div className="ml-auto flex items-center gap-3">
            <span
              className={cn("text-xs tabular-nums text-ink-3", remaining < 200 && "text-ink-2", remaining < 0 && "text-danger")}
              aria-live="polite"
            >
              {remaining < 500 ? remaining : ""}
            </span>
            <Button type="submit" size="sm" disabled={!canPost}>
              {pending ? (source ? "Checking source…" : "Posting…") : replyToId ? "Reply" : "Post"}
            </Button>
          </div>
        </div>
      </div>
    </form>
  );
}
