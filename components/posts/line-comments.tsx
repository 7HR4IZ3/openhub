"use client";

import { ShowMore } from "@/components/ui/show-more";
import { Cross2Icon, Link2Icon } from "@radix-ui/react-icons";
import { useConvexAuth, usePaginatedQuery } from "convex/react";
import Link from "next/link";
import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import type { PostView } from "@/convex/model";
import { CheckIcon, ReplyIcon } from "@/components/ui/action-icons";
import { Button } from "@/components/ui/button";
import { formatCount, cn } from "@/lib/utils";
import { CodeSnippet } from "./code-snippet";
import { SourceCard } from "./source-card";

/** Lines of one of a post's excerpts. */
export type Anchor = { sourceIndex: number; startLine: number; endLine: number };

export function anchorLabel(a: Pick<Anchor, "startLine" | "endLine">): string {
  return a.startLine === a.endLine ? `L${a.startLine}` : `L${a.startLine}–${a.endLine}`;
}

/** `#c-<source>-<start>-<end>`: opens a range's comments on the post page. */
export function anchorHash(a: Anchor): string {
  return `#c-${a.sourceIndex}-${a.startLine}-${a.endLine}`;
}

function parseAnchorHash(hash: string): Anchor | null {
  const m = /^#c-(\d+)-(\d+)-(\d+)$/.exec(hash);
  if (!m) return null;
  const [sourceIndex, startLine, endLine] = [Number(m[1]), Number(m[2]), Number(m[3])];
  return startLine <= endLine ? { sourceIndex, startLine, endLine } : null;
}

const same = (a: Anchor | null, b: Anchor | null) =>
  !!a && !!b && a.sourceIndex === b.sourceIndex && a.startLine === b.startLine && a.endLine === b.endLine;

/** The lines the reply box is about, shared by the post's code and the reply box on its page. */
const LineReply = createContext<{ anchor: Anchor | null; setAnchor: (a: Anchor | null) => void } | null>(null);

export function LineReplyProvider({ children }: { children: React.ReactNode }) {
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const value = useMemo(() => ({ anchor, setAnchor }), [anchor]);
  return <LineReply.Provider value={value}>{children}</LineReply.Provider>;
}

export function useLineReply() {
  return useContext(LineReply);
}

/**
 * A post's excerpts on its own page: click line numbers to select lines
 * (shift-click extends), then reply about them or copy a link. Ranges with
 * comments are marked in the gutter and listed as chips under the code;
 * a chip opens those comments.
 */
export function CommentableSources({ post }: { post: PostView }) {
  const { isAuthenticated } = useConvexAuth();
  const reply = useLineReply();
  const [selection, setSelection] = useState<Anchor | null>(null);
  const [open, setOpen] = useState<Anchor | null>(null);
  const start = useRef<{ sourceIndex: number; line: number } | null>(null);

  // A link to a range's comments opens them.
  useEffect(() => {
    const a = parseAnchorHash(window.location.hash);
    if (a && post.sources[a.sourceIndex]) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setOpen(a);
      document.getElementById(`code-${a.sourceIndex}`)?.scrollIntoView({ block: "start" });
    }
  }, [post.sources]);

  function onLineClick(sourceIndex: number, line: number, extend: boolean) {
    const s = start.current;
    if (extend && s && s.sourceIndex === sourceIndex) {
      setSelection({ sourceIndex, startLine: Math.min(s.line, line), endLine: Math.max(s.line, line) });
    } else if (
      selection &&
      selection.sourceIndex === sourceIndex &&
      selection.startLine === line &&
      selection.endLine === line
    ) {
      start.current = null;
      setSelection(null);
    } else {
      start.current = { sourceIndex, line };
      setSelection({ sourceIndex, startLine: line, endLine: line });
    }
  }

  return (
    <>
      {post.sources.map((source, i) => {
        const counts = post.anchorCounts
          .filter((a) => a.sourceIndex === i)
          .sort((a, b) => a.startLine - b.startLine || a.endLine - b.endLine);
        const shown = selection?.sourceIndex === i ? selection : open?.sourceIndex === i ? open : null;
        return (
          <div key={i} id={`code-${i}`} className="mt-3 scroll-mt-16">
            <SourceCard
              source={source}
              collapseAfter={40}
              lines={{
                selected: shown ? { start: shown.startLine, end: shown.endLine } : null,
                marked: counts.map((a) => ({ start: a.startLine, end: a.endLine })),
                onLineClick: (line, extend) => onLineClick(i, line, extend),
              }}
            />
            {selection?.sourceIndex === i && (
              <SelectionBar
                postId={post._id}
                anchor={selection}
                canReply={isAuthenticated && reply !== null}
                onReply={() => {
                  reply?.setAnchor(selection);
                  setSelection(null);
                  const box = document.getElementById("reply");
                  box?.scrollIntoView({ block: "center", behavior: "smooth" });
                  box?.querySelector("textarea")?.focus({ preventScroll: true });
                }}
                onClear={() => {
                  start.current = null;
                  setSelection(null);
                }}
              />
            )}
            {counts.length > 0 && (
              <ul className="no-scrollbar mt-2 flex gap-1.5 overflow-x-auto" aria-label="Comments on lines">
                {counts.map((a) => {
                  const active = same(open, a);
                  return (
                    <li key={`${a.startLine}-${a.endLine}`} className="shrink-0">
                      <button
                        type="button"
                        aria-pressed={active}
                        aria-label={`${formatCount(a.count)} ${a.count === 1 ? "comment" : "comments"} on ${anchorLabel(a)}`}
                        onClick={() => setOpen(active ? null : a)}
                        className={cn(
                          "flex h-7 items-center gap-1 rounded-full border px-2.5 font-mono text-[12px] transition-colors",
                          active
                            ? "border-accent bg-accent-soft text-accent"
                            : "border-line text-ink-2 hover:border-line-strong hover:text-ink",
                        )}
                      >
                        {anchorLabel(a)}
                        <ReplyIcon active={active} className="ml-0.5 size-3.5" />
                        <span className="tabular-nums">{formatCount(a.count)}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            {open?.sourceIndex === i && (
              <AnchorReplies
                postId={post._id}
                anchor={open}
                onReply={
                  isAuthenticated && reply
                    ? () => {
                        reply.setAnchor(open);
                        document.getElementById("reply")?.querySelector("textarea")?.focus();
                      }
                    : undefined
                }
                onClose={() => setOpen(null)}
              />
            )}
          </div>
        );
      })}
    </>
  );
}

function SelectionBar({
  postId,
  anchor,
  canReply,
  onReply,
  onClear,
}: {
  postId: Id<"posts">;
  anchor: Anchor;
  canReply: boolean;
  onReply: () => void;
  onClear: () => void;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <div
      role="toolbar"
      aria-label="Selected lines"
      className="mt-2 flex w-fit items-center gap-0.5 rounded-full border border-line-strong bg-surface p-1 shadow-[0_8px_30px_rgba(0,0,0,0.08)]"
    >
      <span className="px-2 font-mono text-[12px] text-ink-2">{anchorLabel(anchor)}</span>
      {canReply ? (
        <Button size="sm" className="h-7 rounded-full px-2.5" onClick={onReply} aria-label="Reply about these lines">
          <ReplyIcon className="size-4" /> Reply
        </Button>
      ) : (
        <Button asChild size="sm" variant="ghost" className="h-7 rounded-full px-2.5">
          <Link href={`/signin?next=${encodeURIComponent(`/posts/${postId}`)}`}>
            <ReplyIcon className="size-4" /> Reply
          </Link>
        </Button>
      )}
      <button
        type="button"
        onClick={async () => {
          const url = new URL(`/posts/${postId}${anchorHash(anchor)}`, window.location.origin);
          await navigator.clipboard.writeText(url.toString());
          setCopied(true);
          setTimeout(() => setCopied(false), 1600);
        }}
        aria-label={copied ? "Link copied" : "Copy a link to these lines"}
        title="Copy link"
        className="grid size-7 place-items-center rounded-full text-ink-2 hover:bg-sunken hover:text-ink"
      >
        {copied ? <CheckIcon className="size-4 text-accent" /> : <Link2Icon />}
      </button>
      <button
        type="button"
        onClick={onClear}
        aria-label="Clear selection"
        className="grid size-7 place-items-center rounded-full text-ink-2 hover:bg-sunken hover:text-ink"
      >
        <Cross2Icon />
      </button>
    </div>
  );
}

const PAGE = 10;

/** The comments on one range, under the code they are about. */
function AnchorReplies({
  postId,
  anchor,
  onReply,
  onClose,
}: {
  postId: Id<"posts">;
  anchor: Anchor;
  onReply?: () => void;
  onClose: () => void;
}) {
  const { results, status, loadMore } = usePaginatedQuery(
    api.posts.repliesAt,
    { postId, anchor: { sourceIndex: anchor.sourceIndex, startLine: anchor.startLine, endLine: anchor.endLine } },
    { initialNumItems: PAGE },
  );
  return (
    <section
      aria-label={`Comments on ${anchorLabel(anchor)}`}
      className="mt-2 overflow-hidden rounded-xl border border-line bg-surface"
    >
      <header className="flex items-center gap-2 border-b border-line py-1.5 pr-1.5 pl-3 text-[13px]">
        <span className="font-mono text-ink-2">{anchorLabel(anchor)}</span>
        {onReply && (
          <button
            type="button"
            onClick={onReply}
            aria-label="Reply to these lines"
            title="Reply to these lines"
            className="ml-auto grid size-8 place-items-center rounded-full text-accent hover:bg-accent-soft"
          >
            <ReplyIcon className="size-[18px]" />
          </button>
        )}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close comments"
          className={cn(
            "grid size-7 place-items-center rounded-full text-ink-3 hover:bg-sunken hover:text-ink",
            !onReply && "ml-auto",
          )}
        >
          <Cross2Icon />
        </button>
      </header>
      {status === "LoadingFirstPage" ? (
        <div className="h-16" aria-hidden />
      ) : results.length === 0 ? (
        <p className="px-3 py-4 text-[14px] text-ink-3">No comments on these lines.</p>
      ) : (
        <ol className="divide-y divide-line">
          {results.map((r) => (
            <li key={r._id}>
              <AnchorReplyRow post={r} />
            </li>
          ))}
        </ol>
      )}
      {status === "CanLoadMore" && <ShowMore onClick={() => loadMore(PAGE)} className="border-t border-line py-1" />}
    </section>
  );
}

/** A compact comment: who, and what they said, linking to the reply's own page. */
function AnchorReplyRow({ post }: { post: PostView }) {
  if (post.removed || !post.author) {
    return <p className="px-3 py-2.5 text-[14px] text-ink-3">This comment was deleted.</p>;
  }
  return (
    <Link href={`/posts/${post._id}`} className="block px-3 py-2.5 hover:bg-sunken/60">
      <p className="text-[13px] leading-5">
        <span className="font-semibold">{post.author.name ?? post.author.login}</span>{" "}
        <span className="text-ink-3">@{post.author.login}</span>
      </p>
      <p className="mt-0.5 line-clamp-4 font-serif text-[16px] leading-snug whitespace-pre-wrap">{post.body}</p>
    </Link>
  );
}

/** Above a line comment: the lines it is about, linking to them on the post. */
export function AnchorExcerpt({ post }: { post: PostView }) {
  const excerpt = post.anchorExcerpt;
  if (!excerpt || !post.anchor || !post.replyToId) return null;
  const lines = excerpt.code.split("\n");
  const cut = lines.length > 4;
  return (
    <Link
      href={`/posts/${post.replyToId}${anchorHash(post.anchor)}`}
      className="mt-2 block overflow-hidden rounded-lg border border-line hover:border-line-strong"
      aria-label={`About ${anchorLabel(post.anchor)} of ${excerpt.path}`}
    >
      <p className="truncate border-b border-line px-3 py-1 font-mono text-[11px] text-ink-3">
        {excerpt.path.split("/").pop()} · {anchorLabel(post.anchor)}
      </p>
      <CodeSnippet
        code={cut ? lines.slice(0, 4).join("\n") : excerpt.code}
        language={excerpt.language}
        startLine={excerpt.startLine}
        className="pointer-events-none [&_.code-lines]:py-1"
      />
    </Link>
  );
}
