"use client";

import { useMutation, useQuery } from "convex/react";
import { useId, useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import type { PostView } from "@/convex/model";
import { HistoryIcon } from "@/components/ui/action-icons";
import { EditActions } from "@/components/ui/edit-actions";
import { EDIT_WINDOW_MS } from "@/lib/source";
import { cn, timeAgo } from "@/lib/utils";
import { autoGrow, errorMessage, MAX_BODY, Remaining } from "./composer";
import { PostBody } from "./post-body";
import { TagLimitNote, useMentionPicker } from "./mention-picker";
import { useHydrated } from "@/lib/use-hydrated";

/** Whether the viewer may still edit a post, at `now` (read in an event handler, not while rendering). */
export function canEdit(post: PostView, now: number) {
  return now > 0 && post.viewerIsAuthor && !post.removed && now - post.createdAt < EDIT_WINDOW_MS;
}

/**
 * Edits a post's text in place, styled like the composer: the same serif
 * field and a toolbar line. Escape cancels; ⌘/Ctrl+Enter saves.
 */
export function PostEditor({ post, onDone, className }: { post: PostView; onDone: () => void; className?: string }) {
  const edit = useMutation(api.posts.edit);
  const id = useId();
  const [body, setBody] = useState(post.body);
  const mention = useMentionPicker({
    value: body,
    onChange: setBody,
    context: { replyToId: post.replyToId, quoteOfId: post.quoted?.available ? post.quoted._id : null },
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valid = body.trim().length > 0 && body.length <= MAX_BODY;

  async function save() {
    if (!valid || busy) return;
    if (body === post.body) return onDone();
    setBusy(true);
    setError(null);
    try {
      await edit({ postId: post._id, body });
      onDone();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className={cn("mt-1", className)}
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <label htmlFor={id} className="sr-only">
        Edit post
      </label>
      <textarea
        id={id}
        ref={(el) => {
          if (el) autoGrow(el);
        }}
        value={body}
        autoFocus
        {...mention.fieldProps}
        onFocus={(e) => {
          e.target.setSelectionRange(e.target.value.length, e.target.value.length);
          mention.fieldProps.onFocus(e);
        }}
        onChange={(e) => {
          setBody(e.target.value);
          autoGrow(e.target);
        }}
        onKeyDown={(e) => {
          if (mention.onKeyDown(e)) return;
          if (e.key === "Escape") onDone();
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            void save();
          }
        }}
        rows={2}
        className="block w-full resize-none bg-transparent py-1.5 font-serif text-[19px] leading-relaxed placeholder:text-ink-3 focus:outline-none"
      />
      {mention.popover}
      <TagLimitNote text={body} className="mb-1" />
      <div className="mt-1 flex items-center justify-end gap-2 border-t border-line pt-2">
        {error && (
          <p role="alert" className="mr-auto text-[13px] text-danger">
            {error}
          </p>
        )}
        <Remaining length={body.length} />
        <EditActions onCancel={onDone} disabled={!valid || busy} />
      </div>
    </form>
  );
}

/**
 * The history mark after a post's time once it has been edited. On a post's own
 * page it is a button that shows the earlier versions.
 */
export function EditedMark({ editedAt, open, onToggle }: { editedAt: number; open?: boolean; onToggle?: () => void }) {
  const hydrated = useHydrated();
  const label = hydrated ? `Edited ${new Date(editedAt).toLocaleString()}` : "Edited";
  const icon = <HistoryIcon active={open} className="size-3.5" />;
  if (!onToggle)
    return (
      <span className="shrink-0 text-ink-3" title={label}>
        {icon}
        <span className="sr-only">{label}</span>
      </span>
    );
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      aria-label={open ? "Hide earlier versions" : `${label}. Show earlier versions`}
      title={label}
      className={cn("shrink-0 rounded-full p-1 hover:bg-sunken", open ? "text-accent" : "text-ink-3 hover:text-ink")}
    >
      {icon}
    </button>
  );
}

/** A post's earlier texts, newest first. */
export function EditHistory({ postId }: { postId: Id<"posts"> }) {
  const edits = useQuery(api.posts.edits, { postId });
  if (!edits || edits.length === 0) return null;
  return (
    <ol aria-label="Earlier versions" className="mt-3 space-y-3 border-l-2 border-line pl-3">
      {[...edits].reverse().map((e) => (
        <li key={e.at}>
          <time dateTime={new Date(e.at).toISOString()} className="text-[13px] text-ink-3">
            {timeAgo(e.at)}
          </time>
          <PostBody text={e.body} className="mt-0.5 text-ink-2" />
        </li>
      ))}
    </ol>
  );
}
