"use client";

import { ExternalLinkIcon, FileTextIcon } from "@radix-ui/react-icons";
import Link from "next/link";
import { useId, useState } from "react";
import { CodeSnippet } from "./code-snippet";
import { SuggestionDiff } from "./suggestion-diff";
import {
  formatLineHashes,
  formatRangesLabel,
  githubBlobUrl,
  rangesOf,
  readerBlobUrl,
  shortSha,
  type LineRange,
} from "@/lib/source";
import { RangeSnippet } from "./range-snippet";
import { cn } from "@/lib/utils";

export type SourceRef = {
  owner: string;
  repo: string;
  commitSha: string;
  ref: string | null;
  path: string;
  startLine: number;
  endLine: number;
  language: string;
  code: string;
  license: string | null;
  /** A suggested change: the author's replacement for these lines. */
  proposed?: string;
  /** Several ranges of the file; `startLine`–`endLine` is then their span and `code` only their lines. */
  ranges?: LineRange[];
};

/** The code a post is about, pinned to its commit, with links back to the source. */
export function SourceCard({
  source,
  collapseAfter = 14,
  className,
  lines,
  actions,
}: {
  source: SourceRef;
  collapseAfter?: number;
  className?: string;
  /** Buttons at the end of the header, after a divider (Write's suggest and remove). */
  actions?: React.ReactNode;
  /** Selectable lines with comment marks, on a post's own page. */
  lines?: Pick<React.ComponentProps<typeof CodeSnippet>, "selected" | "marked" | "onLineClick">;
}) {
  const range = { start: source.startLine, end: source.endLine };
  const ranges = rangesOf(source);
  const several = ranges.length > 1;
  // The reader's address takes every range; GitHub's only one, so it gets the span.
  const reader = several
    ? `${readerBlobUrl(source.owner, source.repo, source.commitSha, source.path)}#${formatLineHashes(ranges)}`
    : readerBlobUrl(source.owner, source.repo, source.commitSha, source.path, range);
  const fileName = source.path.split("/").pop();
  const dir = source.path.slice(0, source.path.length - (fileName?.length ?? 0));
  const meta = (
    <>
      <span>{formatRangesLabel(ranges)}</span>
      <span title={source.commitSha}>
        {source.ref && source.ref !== source.commitSha ? `${source.ref} @ ` : "@ "}
        {shortSha(source.commitSha)}
      </span>
      {source.license && <span>{source.license}</span>}
    </>
  );
  return (
    <figure className={cn("overflow-hidden rounded-xl border border-line bg-surface", className)}>
      <figcaption className="flex items-center gap-2 border-b border-line px-3 py-2 text-[13px]">
        <FileTextIcon className="shrink-0 text-ink-3" />
        <div className="min-w-0 flex-1 truncate">
          <Link href={`/repos/${source.owner}/${source.repo}`} className="font-medium text-ink hover:underline">
            {source.owner}/{source.repo}
          </Link>
          <span className="text-ink-3"> · </span>
          <Link href={reader} className="text-ink-2 hover:text-ink hover:underline" title={source.path}>
            <span className="max-sm:hidden">{dir}</span>
            <span className="font-medium">{fileName}</span>
          </Link>
        </div>
        <CardMeta place="header">{meta}</CardMeta>
        {source.proposed !== undefined && (
          <span
            className={cn(
              "shrink-0 rounded-full border border-line-strong px-2 py-px text-[11px] font-medium text-ink-2",
              // Write's own buttons say it on phones, where the file name needs the room.
              actions && "max-sm:hidden",
            )}
            title="The author's proposed change to these lines, not the repository's code"
          >
            Suggested
          </span>
        )}
        <a
          href={githubBlobUrl(source.owner, source.repo, source.commitSha, source.path, range)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-6 min-w-6 shrink-0 items-center justify-center rounded p-1 text-ink-3 hover:bg-sunken hover:text-ink"
          aria-label="Open on GitHub"
          title="Open on GitHub"
        >
          <ExternalLinkIcon />
        </a>
        <CardActions>{actions}</CardActions>
      </figcaption>
      {several ? (
        <RangeSnippet source={source} collapseAfter={collapseAfter} />
      ) : source.proposed !== undefined ? (
        <SuggestionDiff
          original={source.code}
          proposed={source.proposed}
          startLine={source.startLine}
          collapseAfter={collapseAfter}
        />
      ) : (
        <CodeSnippet
          code={source.code}
          language={source.language}
          startLine={source.startLine}
          collapseAfter={collapseAfter}
          {...lines}
        />
      )}
      <CardMeta place="footer">{meta}</CardMeta>
    </figure>
  );
}

/**
 * A card's lines, commit and licence. From 640px they sit in the header,
 * before its buttons, so the card spends no row on them; on phones, where
 * the header has no room, in a footer row.
 */
export function CardMeta({ place, children }: { place: "header" | "footer"; children: React.ReactNode }) {
  return place === "header" ? (
    <span className="hidden shrink-0 items-center gap-2.5 font-mono text-[11px] text-ink-3 sm:flex">{children}</span>
  ) : (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line px-3 py-1.5 font-mono text-[11px] text-ink-3 sm:hidden">
      {children}
    </div>
  );
}

/** A card header's own buttons, set apart from its links by a hairline. */
export function CardActions({ children }: { children?: React.ReactNode }) {
  if (!children) return null;
  return (
    <span className="-my-1 -mr-1.5 flex shrink-0 items-center gap-0.5 border-l border-line pl-1.5">{children}</span>
  );
}

/** A round icon button for `CardActions`. */
export const CARD_ACTION =
  "grid size-7 place-items-center rounded-full text-ink-3 transition-colors hover:bg-sunken hover:text-ink";

/**
 * Several excerpts in a feed card: a strip of file tabs over one card, so the
 * post stays short. The post page shows them stacked instead.
 */
export function SourceTabs({ sources, className }: { sources: SourceRef[]; className?: string }) {
  const [active, setActive] = useState(0);
  const id = useId();
  const current = sources[active] ?? sources[0]!;
  return (
    <div className={className}>
      <div
        role="tablist"
        aria-label="Code in this post"
        className="no-scrollbar -mx-1 mb-1.5 flex gap-1 overflow-x-auto px-1"
      >
        {sources.map((s, i) => {
          const selected = i === active;
          return (
            <button
              key={i}
              type="button"
              role="tab"
              id={`${id}-tab-${i}`}
              aria-selected={selected}
              aria-controls={`${id}-panel`}
              title={`${s.owner}/${s.repo}/${s.path}`}
              onClick={() => setActive(i)}
              className={cn(
                "shrink-0 rounded-full border px-2.5 py-1 font-mono text-[12px] whitespace-nowrap transition-colors",
                selected
                  ? "border-line-strong bg-surface text-ink"
                  : "border-transparent text-ink-3 hover:bg-sunken hover:text-ink-2",
              )}
            >
              {s.path.split("/").pop()}
              <span className="text-ink-3">
                :
                {rangesOf(s)
                  .map((r) => (r.start === r.end ? `${r.start}` : `${r.start}–${r.end}`))
                  .join(",")}
              </span>
            </button>
          );
        })}
      </div>
      <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-tab-${active}`}>
        <SourceCard key={active} source={current} />
      </div>
    </div>
  );
}
