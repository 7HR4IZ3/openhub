"use client";

import { Cross2Icon } from "@radix-ui/react-icons";
import type { FunctionReturnType } from "convex/server";
import Link from "next/link";
import { useEffect, useRef } from "react";
import type { api } from "@/convex/_generated/api";
import { ReplyIcon } from "@/components/ui/action-icons";
import { Avatar } from "@/components/ui/avatar";
import { formatLineLabel, type LineRange } from "@/lib/source";
import { cn, formatCount, timeAgo } from "@/lib/utils";

export type FileDiscussions = FunctionReturnType<typeof api.codeRefs.forFile>;
type Entry = FileDiscussions["posts"][number];

const overlaps = (a: LineRange, b: { startLine: number; endLine: number }) =>
  a.start <= b.endLine && b.startLine <= a.end;

/** Posts at this commit that quote any of `range`, or every post when `range` is null. */
export function discussionsFor(data: FileDiscussions, range: LineRange | null): Entry[] {
  if (!range) return data.posts;
  return data.posts.filter((e) => e.atCommit && e.ranges.some((r) => overlaps(range, r)));
}

/**
 * The posts that quote this file: a side panel on desktop, a bottom sheet on
 * phones. With `range`, only the posts about those lines.
 */
export function DiscussionsPanel({
  data,
  range,
  open,
  onClose,
  onShowAll,
}: {
  data: FileDiscussions;
  range: LineRange | null;
  open: boolean;
  onClose: () => void;
  onShowAll: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const entries = discussionsFor(data, range);
  const here = entries.filter((e) => e.atCommit);
  const elsewhere = entries.filter((e) => !e.atCommit);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      aria-label="Posts about this file"
      className={cn(
        "max-h-none max-w-none overflow-hidden border-line bg-surface p-0 text-ink backdrop:bg-black/40",
        // A bottom sheet on phones, a side panel from md up.
        "mx-0 mt-auto mb-0 h-[min(85dvh,720px)] w-full rounded-t-2xl border-t",
        "md:mt-0 md:mr-0 md:ml-auto md:h-dvh md:w-[420px] md:rounded-none md:border-t-0 md:border-l",
      )}
    >
      <div className="flex h-full flex-col">
        <div className="flex h-12 shrink-0 items-center gap-2 border-b border-line pr-2 pl-4">
          <ReplyIcon className="size-[18px] text-ink-3" />
          <h2 className="text-[15px] font-semibold">{formatCount(entries.length)}</h2>
          {range && (
            <button
              type="button"
              onClick={onShowAll}
              className="flex items-center gap-1 rounded-full bg-sunken px-2.5 py-1 font-mono text-[12px] text-ink-2 hover:text-ink"
              title="Show every post about this file"
            >
              {formatLineLabel(range)}
              <Cross2Icon className="size-3" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="ml-auto rounded-full p-2 text-ink-3 hover:bg-sunken hover:text-ink"
            aria-label="Close"
          >
            <Cross2Icon />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[env(safe-area-inset-bottom)]">
          {entries.length === 0 && <p className="px-4 py-12 text-center text-sm text-ink-3">No posts yet.</p>}
          {here.map((e) => (
            <Row key={e.post._id} entry={e} />
          ))}
          {elsewhere.length > 0 && (
            <>
              <p className="border-b border-line bg-sunken/60 px-4 py-2 text-[12px] font-medium text-ink-3">
                At other commits
              </p>
              {elsewhere.map((e) => (
                <Row key={e.post._id} entry={e} />
              ))}
            </>
          )}
        </div>
      </div>
    </dialog>
  );
}

function Row({ entry: { post, ranges } }: { entry: Entry }) {
  const author = post.author;
  return (
    <Link
      href={`/posts/${post._id}`}
      className="flex gap-3 border-b border-line px-4 py-3 transition-colors hover:bg-sunken/60"
    >
      <Avatar src={author?.avatarUrl ?? null} name={author?.login ?? "?"} size={32} />
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 text-[14px] leading-5">
          <span className="truncate font-semibold">{author?.name ?? author?.login ?? "Deleted account"}</span>
          <span className="shrink-0 text-ink-3">· {timeAgo(post.createdAt)}</span>
        </p>
        {post.body && <p className="mt-0.5 line-clamp-2 font-serif text-[15px] leading-snug">{post.body}</p>}
        <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-ink-3">
          {ranges.map((r) => (
            <span key={`${r.startLine}-${r.endLine}`} className="font-mono">
              {r.startLine === r.endLine ? `L${r.startLine}` : `L${r.startLine}–${r.endLine}`}
            </span>
          ))}
          {post.replyCount > 0 && (
            <span className="flex items-center gap-1">
              <ReplyIcon className="size-3.5" />
              {formatCount(post.replyCount)}
            </span>
          )}
        </p>
      </div>
    </Link>
  );
}
