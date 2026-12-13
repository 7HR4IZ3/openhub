"use client";

import { useMutation } from "convex/react";
import { ConvexError } from "convex/values";
import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useViewer } from "@/components/shell/account";
import { Cross2Icon } from "@radix-ui/react-icons";
import { anchorLabel, type Anchor } from "./line-comments";

export const MAX_BODY = 4000;

export function errorMessage(e: unknown): string {
  if (e instanceof ConvexError && typeof e.data === "string") return e.data;
  return "Something went wrong. Try again.";
}

/** The characters left, shown once fewer than 500 remain. */
export function Remaining({ length, max = MAX_BODY }: { length: number; max?: number }) {
  const remaining = max - length;
  return (
    <span
      className={cn("text-xs tabular-nums text-ink-3", remaining < 200 && "text-ink-2", remaining < 0 && "text-danger")}
      aria-live="polite"
    >
      {remaining < Math.min(500, max / 4) ? remaining : ""}
    </span>
  );
}

/** Grows a textarea with its text. */
export function autoGrow(el: HTMLTextAreaElement) {
  el.style.height = "auto";
  el.style.height = `${el.scrollHeight}px`;
}

/**
 * A quick text post or reply, on Home and under a post. Posts with code,
 * quotes and threads are written on the Write page (`WriteForm`).
 */
export function Composer({
  replyToId = null,
  placeholder,
  autoFocus,
  compact,
  onPosted,
  anchor = null,
  onClearAnchor,
}: {
  /** Publish as a reply to this post. */
  replyToId?: Id<"posts"> | null;
  /** The lines of the post's code this reply is about. */
  anchor?: Anchor | null;
  onClearAnchor?: () => void;
  placeholder?: string;
  autoFocus?: boolean;
  compact?: boolean;
  onPosted?: (id: string) => void;
}) {
  const { viewer } = useViewer();
  const createText = useMutation(api.posts.createText);
  const reply = useMutation(api.posts.reply);
  const router = useRouter();
  const [body, setBody] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLTextAreaElement>(null);
  const id = useId();

  const canPost = body.trim().length > 0 && body.length <= MAX_BODY && !pending;

  async function submit() {
    if (!canPost) return;
    setPending(true);
    setError(null);
    try {
      const postId = replyToId
        ? await reply({ postId: replyToId, body, anchor })
        : await createText({ body, quoteOfId: null });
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
          {replyToId ? "Write a reply" : "Write a post"}
        </label>
        <textarea
          id={id}
          ref={ref}
          value={body}
          autoFocus={autoFocus}
          onChange={(e) => {
            setBody(e.target.value);
            autoGrow(e.target);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              void submit();
            }
          }}
          rows={compact ? 2 : 4}
          placeholder={placeholder ?? "What are you reading?"}
          className="block w-full resize-none bg-transparent py-2 font-serif text-[19px] leading-relaxed placeholder:text-ink-3 focus:outline-none"
        />
        {anchor && (
          <p className="mb-1 flex w-fit items-center gap-1 rounded-full border border-line bg-surface py-0.5 pr-0.5 pl-2.5 font-mono text-[12px] text-ink-2">
            <span className="sr-only">About </span>
            {anchor.sourceIndex > 0 ? `#${anchor.sourceIndex + 1} ` : ""}
            {anchorLabel(anchor)}
            <button
              type="button"
              onClick={onClearAnchor}
              aria-label="Reply to the whole post instead"
              className="grid size-6 place-items-center rounded-full text-ink-3 hover:bg-sunken hover:text-ink"
            >
              <Cross2Icon />
            </button>
          </p>
        )}
        {error && (
          <p role="alert" className="mt-1 text-sm text-danger">
            {error}
          </p>
        )}
        <div className="mt-2 flex items-center justify-between gap-3 border-t border-line pt-3">
          <p className="text-xs text-ink-3 max-sm:hidden">Markdown works. ⌘/Ctrl + Enter to post.</p>
          <div className="ml-auto flex items-center gap-3">
            <Remaining length={body.length} />
            <Button type="submit" size="sm" disabled={!canPost}>
              {pending ? "Posting…" : replyToId ? "Reply" : "Post"}
            </Button>
          </div>
        </div>
      </div>
    </form>
  );
}
