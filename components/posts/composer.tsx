"use client";

import { useAction, useMutation } from "convex/react";
import { ConvexError } from "convex/values";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useViewer } from "@/components/shell/account";
import { AddCodeIcon } from "@/components/ui/action-icons";
import { clearDraft, readDraft, writeDraft } from "./draft";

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
 * Writes a post. With `sources`, the server re-reads those exact lines from
 * GitHub at the pinned commits and stores them with the post.
 */
export function Composer({
  sources = [],
  draft,
  replyToId = null,
  quoteOfId = null,
  placeholder,
  autoFocus,
  compact,
  onPosted,
  attachment,
}: {
  sources?: ComposerSource[];
  /**
   * On the Write page: the text is kept in this tab while code is added from
   * the reader or by link, and `search` is the page's pinned query string.
   */
  draft?: { search: string; canAddCode: boolean };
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
  const publish = useAction(api.posts.publish);
  const router = useRouter();
  const [body, setBody] = useState("");
  const [adding, setAdding] = useState(false);
  const context = `${replyToId ?? ""}:${quoteOfId ?? ""}`;
  const search = draft?.search;
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLTextAreaElement>(null);
  const id = useId();

  // Bring back the text typed before code was added; remember where the draft is.
  useEffect(() => {
    if (search === undefined) return;
    const saved = readDraft();
    // Storage is only readable after hydration, so the text arrives in an effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (saved && saved.context === context && saved.body) setBody((b) => b || saved.body);
  }, [search, context]);
  useEffect(() => {
    if (search !== undefined) writeDraft({ body, search, context, sourceCount: sources.length });
  }, [body, search, context, sources.length]);

  const remaining = MAX - body.length;
  const canPost = body.trim().length > 0 && remaining >= 0 && !pending;

  async function submit() {
    if (!canPost) return;
    setPending(true);
    setError(null);
    try {
      const postId = sources.length > 0
        ? await publish({ body, sources, replyToId, quoteOfId })
        : replyToId
          ? await reply({ postId: replyToId, body })
          : await createText({ body, quoteOfId });
      setBody("");
      if (search !== undefined) clearDraft();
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
          {sources.length > 0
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
            (sources.length > 0 ? "What's interesting about this code?" : quoteOfId ? "Add a comment" : "What are you reading?")
          }
          className="block w-full resize-none bg-transparent py-2 font-serif text-[19px] leading-relaxed placeholder:text-ink-3 focus:outline-none"
        />
        {attachment && <div className="mb-3">{attachment}</div>}
        {adding && search !== undefined && (
          <AddCodeField
            onCancel={() => setAdding(false)}
            onAdd={(link) => {
              writeDraft({ body, search, context, sourceCount: sources.length });
              router.push(`/compose?${search}${search ? "&" : ""}link=${encodeURIComponent(link)}`, { scroll: false });
            }}
          />
        )}
        {error && (
          <p role="alert" className="mt-1 text-sm text-danger">
            {error}
          </p>
        )}
        <div className="mt-2 flex items-center justify-between gap-3 border-t border-line pt-3">
          {draft?.canAddCode && (
            <button
              type="button"
              onClick={() => setAdding((a) => !a)}
              aria-expanded={adding}
              aria-label="Add code from a GitHub link"
              title="Add code"
              className={cn(
                "-ml-1.5 grid size-9 place-items-center rounded-full text-ink-3 transition-colors hover:bg-accent/10 hover:text-accent",
                adding && "text-accent",
              )}
            >
              <AddCodeIcon active={adding} className="size-[19px]" />
            </button>
          )}
          <p className="text-xs text-ink-3 max-sm:hidden">Markdown works. ⌘/Ctrl + Enter to post.</p>
          <div className="ml-auto flex items-center gap-3">
            <span
              className={cn("text-xs tabular-nums text-ink-3", remaining < 200 && "text-ink-2", remaining < 0 && "text-danger")}
              aria-live="polite"
            >
              {remaining < 500 ? remaining : ""}
            </span>
            <Button type="submit" size="sm" disabled={!canPost}>
              {pending ? (sources.length > 0 ? "Checking source…" : "Posting…") : replyToId ? "Reply" : "Post"}
            </Button>
          </div>
        </div>
      </div>
    </form>
  );
}

/** A GitHub link to lines, added to the draft by the Write page. */
function AddCodeField({ onAdd, onCancel }: { onAdd: (link: string) => void; onCancel: () => void }) {
  const [link, setLink] = useState("");
  const id = useId();
  return (
    <div className="mb-2 flex gap-2">
      <label htmlFor={id} className="sr-only">
        GitHub link to lines
      </label>
      <input
        id={id}
        type="url"
        autoFocus
        value={link}
        onChange={(e) => setLink(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") onCancel();
          if (e.key === "Enter") {
            e.preventDefault();
            if (link.trim()) onAdd(link.trim());
          }
        }}
        placeholder="https://github.com/owner/repo/blob/main/file.ts#L10-L24"
        className="h-9 min-w-0 flex-1 rounded-md border border-line bg-surface px-3 font-mono text-[16px] placeholder:text-ink-3 focus:border-line-strong focus:outline-none sm:text-[13px]"
      />
      <Button type="button" size="sm" variant="outline" disabled={!link.trim()} onClick={() => onAdd(link.trim())}>
        Add
      </Button>
    </div>
  );
}
