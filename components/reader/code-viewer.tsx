"use client";

import { ChatBubbleIcon, Cross2Icon, ExternalLinkIcon, FileTextIcon, Link2Icon, PlusIcon } from "@radix-ui/react-icons";
import { useQuery } from "convex/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useDraft } from "@/components/posts/draft";
import { api } from "@/convex/_generated/api";
import {
  AddRangeIcon,
  HistoryIcon,
  OutlineIcon,
  PencilIcon,
  ReplyIcon,
  TourIcon,
  WrapIcon,
} from "@/components/ui/action-icons";
import { finishTourPick, useTourPick } from "@/components/tours/pick";
import { HistoryPanel } from "./history-panel";
import type { OutlineSymbol } from "@/lib/outline";
import { OutlinePanel } from "./outline-panel";
import { SaveLines } from "./save-lines";
import { CopyLinesImage } from "./copy-lines-image";
import { DiscussionsPanel, discussionsFor } from "./discussions-panel";
import {
  composeSearch,
  encodePath,
  formatSourceParam,
  formatLineHashes,
  formatRangesLabel,
  MAX_RANGES,
  normalizeRanges,
  parseLineHashes,
  rangeLines,
  githubBlobUrl,
  MAX_POST_SOURCES,
  MAX_SNIPPET_LINES,
  nextSelection,
  partParam,
  readerBlobUrl,
  type LineRange,
} from "@/lib/source";
import { cn, formatBytes } from "@/lib/utils";

/**
 * Read-only file view. Click a line number to select it; shift-click to
 * extend. The selection lives in the URL hash (`#L10-L20`) so it can be shared,
 * and can be turned into a post pinned to this commit.
 */
export function CodeViewer({
  html,
  lineCount,
  owner,
  repo,
  sha,
  refName,
  path,
  size,
  language,
  symbols = [],
  initialRanges = null,
}: {
  html: string;
  /** Lines selected when the address has none, such as a tour step's (F38). */
  initialRanges?: LineRange[] | null;
  /** The file's outline (F43), from `outlineSymbols` on the server; empty when the language has none. */
  symbols?: OutlineSymbol[];
  lineCount: number;
  size: number;
  language: string | null;
  owner: string;
  repo: string;
  sha: string;
  refName: string;
  path: string;
}) {
  const container = useRef<HTMLDivElement>(null);
  const anchor = useRef<number | null>(null);
  const [range, setRange] = useState<LineRange | null>(null);
  // Ranges kept with "Add another range"; the post quotes them with `range`.
  const [pinned, setPinned] = useState<LineRange[]>([]);
  const all = normalizeRanges(range ? [...pinned, range] : pinned);
  const [wrap, setWrap] = useState(false);
  const [copied, setCopied] = useState(false);
  // Posts that quote this file; the panel shows all of them or those about a selection.
  const discussions = useQuery(api.codeRefs.forFile, { owner, repo, path, sha });
  const [panel, setPanel] = useState<"all" | "selection" | null>(null);
  const [outline, setOutline] = useState(false);
  // The file's history (F44), or who last changed the selected lines.
  const [history, setHistory] = useState<"file" | "lines" | null>(null);
  // A post being written in this tab, which the selection can be added to.
  // Selections join the draft's last part, while it has room for more code.
  const saved = useDraft();
  const lastPart = saved ? saved.bodies.length - 1 : 0;
  const hasCode = saved ? saved.partSources.some((n) => n > 0) || saved.bodies.length > 1 || !!saved.picking : false;
  const draft = saved && hasCode && (saved.partSources[lastPart] ?? 0) < MAX_POST_SOURCES ? saved : null;
  const gutterCh = String(lineCount).length;

  // Read the selection from the hash on load and on back/forward.
  useEffect(() => {
    const read = (scroll: boolean) => {
      const fromHash = parseLineHashes(window.location.hash);
      const read = (fromHash && fromHash.length > 0 ? fromHash : (initialRanges ?? []))
        .filter((r) => r.start <= lineCount)
        .map((r) => ({ start: r.start, end: Math.min(r.end, lineCount) }))
        .slice(0, MAX_RANGES);
      // The last range stays live; the others are kept.
      const valid = read[read.length - 1] ?? null;
      setPinned(read.slice(0, -1));
      setRange(valid);
      anchor.current = valid?.start ?? null;
      const top = read[0];
      if (top && scroll) {
        // Two frames on, so anything that covers the page (a tour's note sheet) has been measured
        // and set the page's scroll padding first.
        requestAnimationFrame(() =>
          requestAnimationFrame(() =>
            container.current?.querySelector(`[data-line="${top.start}"]`)?.scrollIntoView({ block: "center" }),
          ),
        );
      }
    };
    read(true);
    const onHash = () => read(false);
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [lineCount, initialRanges]);

  // Paint the selection onto the server-rendered lines.
  useEffect(() => {
    const root = container.current;
    if (!root) return;
    root.querySelectorAll("[data-selected]").forEach((el) => el.removeAttribute("data-selected"));
    for (const r of [...pinned, ...(range ? [range] : [])]) {
      for (let n = r.start; n <= r.end; n++) {
        root.querySelector(`[data-line="${n}"]`)?.setAttribute("data-selected", "");
      }
    }
  }, [range, pinned, html]);

  // Mark the lines posts quote at this commit, like line comments on a post.
  useEffect(() => {
    const root = container.current;
    if (!root) return;
    root.querySelectorAll("[data-commented]").forEach((el) => el.removeAttribute("data-commented"));
    for (const m of discussions?.marks ?? []) {
      for (let n = m.startLine; n <= Math.min(m.endLine, lineCount); n++) {
        root.querySelector(`[data-line="${n}"]`)?.setAttribute("data-commented", "");
      }
    }
  }, [discussions, html, lineCount]);

  const writeHash = useCallback((ranges: LineRange[]) => {
    const url = new URL(window.location.href);
    url.hash = ranges.length > 0 ? formatLineHashes(normalizeRanges(ranges)) : "";
    window.history.replaceState(window.history.state, "", url);
  }, []);
  const select = (next: LineRange | null) => {
    setRange(next);
    writeHash(next ? [...pinned, next] : pinned);
  };
  /** Keeps the current range and starts another. */
  const pinRange = () => {
    if (!range) return;
    setPinned(normalizeRanges([...pinned, range]));
    setRange(null);
    anchor.current = null;
  };
  const clearAll = () => {
    setPinned([]);
    setRange(null);
    anchor.current = null;
    writeHash([]);
  };

  // Touch has no Shift: a second tap extends instead (`nextSelection`).
  const pointer = useRef<string>("mouse");
  // Whether the last selection came from a tap, for the "tap another line" hint.
  const [touch, setTouch] = useState(false);
  const onClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const line = (e.target as HTMLElement).closest<HTMLElement>("[data-line]");
    if (!line) return;
    const isTouch = pointer.current !== "mouse";
    // With a mouse only the number gutter selects, so the code stays copyable;
    // on a phone the whole line is the target, since a tap never copies.
    // The number gutter is a sticky ::before pinned to the scroller's left edge.
    const g = getComputedStyle(line, "::before");
    const gutterPx = parseFloat(g.width) + parseFloat(g.paddingLeft) + parseFloat(g.paddingRight);
    const left = e.currentTarget.getBoundingClientRect().left;
    if (!isTouch && e.clientX - left > gutterPx) return;
    if (isTouch && window.getSelection()?.toString()) return;
    const next = nextSelection(range, anchor.current, Number(line.dataset.line), {
      shift: e.shiftKey,
      touch: isTouch,
    });
    anchor.current = next.anchor;
    setTouch(isTouch);
    select(next.range);
  };

  const aboutSelection = discussions && range ? discussionsFor(discussions, range).length : 0;
  const several = all.length > 1;
  const tooMany = rangeLines(all) > MAX_SNIPPET_LINES;
  const first = all[0];
  const lastRange = all[all.length - 1];
  const selected =
    first && lastRange
      ? {
          owner,
          repo,
          sha,
          ref: refName,
          path,
          start: first.start,
          end: lastRange.end,
          ...(several ? { ranges: all } : {}),
        }
      : null;
  const composeHref = selected ? `/compose?${composeSearch({ parts: [[selected]] })}` : "#";
  // A tour's owner picking lines for a step: the selection goes back to the tour's form.
  const router = useRouter();
  const pick = useTourPick();
  const pickHere = !!pick && (pick.repo === null || pick.repo.toLowerCase() === `${owner}/${repo}`.toLowerCase());
  const addHref =
    selected && draft
      ? `/compose?${draft.search}${draft.search ? "&" : ""}${new URLSearchParams({ [partParam(lastPart)]: formatSourceParam(selected) })}`
      : null;

  return (
    <div className="relative">
      <div className="flex h-10 items-center justify-between gap-3 border-b border-line px-3 text-[12px] text-ink-3 md:px-4">
        <p className="min-w-0 truncate">
          {lineCount.toLocaleString("en-US")} {lineCount === 1 ? "line" : "lines"}
          <span aria-hidden> · </span>
          {formatBytes(size)}
          {language && (
            <>
              <span aria-hidden> · </span>
              {language}
            </>
          )}
          <span className="max-lg:hidden"> · Click a line number to select, shift-click to extend</span>
          <span className="lg:hidden"> · Tap a line, then another for a range</span>
        </p>
        <div className="-mr-1.5 flex shrink-0 items-center gap-0.5">
          {discussions && discussions.posts.length > 0 && (
            <button
              type="button"
              onClick={() => setPanel("all")}
              className="flex h-8 items-center gap-1.5 rounded-full px-2.5 font-medium text-accent hover:bg-sunken"
              title="Posts about this file"
              aria-label={`${discussions.posts.length} posts about this file`}
            >
              <ReplyIcon className="size-4" />
              <span className="tabular-nums">{discussions.posts.length}</span>
            </button>
          )}
          {symbols.length > 0 && (
            <button
              type="button"
              onClick={() => setOutline(true)}
              className="grid size-8 place-items-center rounded-full text-ink-2 hover:bg-sunken hover:text-ink"
              title="Outline"
              aria-label={`Outline, ${symbols.length} symbols`}
              aria-haspopup="dialog"
            >
              <OutlineIcon className="size-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setHistory("file")}
            className="grid size-8 place-items-center rounded-full text-ink-2 hover:bg-sunken hover:text-ink"
            title="History"
            aria-label="History of this file"
            aria-haspopup="dialog"
          >
            <HistoryIcon className="size-4" />
          </button>
          <a
            href={`https://raw.githubusercontent.com/${owner}/${repo}/${sha}/${encodePath(path)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="grid size-8 place-items-center rounded-full text-ink-2 hover:bg-sunken hover:text-ink"
            title="Raw file"
            aria-label="Raw file"
          >
            <FileTextIcon />
          </a>
          <button
            type="button"
            aria-pressed={wrap}
            onClick={() => setWrap((w) => !w)}
            className={cn(
              "grid size-8 place-items-center rounded-full hover:bg-sunken",
              wrap ? "text-accent" : "text-ink-2 hover:text-ink",
            )}
            title={wrap ? "Don't wrap lines" : "Wrap lines"}
            aria-label="Wrap lines"
          >
            <WrapIcon active={wrap} className="size-4" />
          </button>
        </div>
      </div>
      <div
        ref={container}
        onPointerDown={(e) => {
          pointer.current = e.pointerType;
        }}
        onClick={onClick}
        tabIndex={0}
        className={cn("code-lines is-selectable overflow-x-auto py-2", wrap && "code-wrap")}
        style={{ "--gutter": `${gutterCh}ch` } as React.CSSProperties}
        dangerouslySetInnerHTML={{ __html: html }}
      />

      <HistoryPanel
        target={{ owner, repo, sha, path }}
        lines={history === "lines" && range ? range : null}
        open={history !== null}
        onClose={() => setHistory(null)}
        onShowFile={() => setHistory("file")}
      />
      {symbols.length > 0 && (
        <OutlinePanel
          symbols={symbols}
          open={outline}
          current={range?.start ?? null}
          onClose={() => setOutline(false)}
          onPick={(line) => {
            setOutline(false);
            setPinned([]);
            anchor.current = line;
            setRange({ start: line, end: line });
            writeHash([{ start: line, end: line }]);
            container.current?.querySelector(`[data-line="${line}"]`)?.scrollIntoView({ block: "center" });
          }}
        />
      )}
      {discussions && (
        <DiscussionsPanel
          data={discussions}
          range={panel === "selection" ? range : null}
          open={panel !== null}
          onClose={() => setPanel(null)}
          onShowAll={() => setPanel("all")}
        />
      )}
      {first && lastRange && (
        <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom)+var(--bottom-sheet,0px))] z-10 flex flex-col items-center px-3 pb-1 md:bottom-[calc(1rem+var(--bottom-sheet,0px))] md:pb-3">
          {(!range || (touch && range.start === range.end)) && (
            <p
              aria-live="polite"
              className="mb-1.5 rounded-full bg-ink/85 px-3 py-1 text-[12px] font-medium text-bg shadow-sm"
            >
              {!range
                ? touch
                  ? "Tap the next range's first line"
                  : "Click the next range's first line number"
                : "Tap another line to select a range"}
            </p>
          )}
          <div
            role="toolbar"
            aria-label="Selected lines"
            className="no-scrollbar relative flex max-w-full items-center gap-0.5 overflow-x-auto rounded-2xl border border-line-strong bg-surface/95 p-1.5 shadow-[0_8px_30px_rgba(0,0,0,0.12)] backdrop-blur-xl sm:gap-1"
          >
            <span className="px-2 text-[13px] font-medium whitespace-nowrap">{formatRangesLabel(all)}</span>
            {tooMany ? (
              <span className="px-2 text-[12px] text-ink-3">Select {MAX_SNIPPET_LINES} lines or fewer to discuss</span>
            ) : (
              <>
                <Button asChild size="sm" title="Discuss these lines">
                  <Link href={composeHref}>
                    <ChatBubbleIcon /> <span className="max-sm:sr-only">Discuss</span>
                  </Link>
                </Button>
                {range && all.length < MAX_RANGES && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={pinRange}
                    title="Keep these lines and select another range of this file"
                    aria-label="Add another range"
                  >
                    <AddRangeIcon className="size-4" />
                  </Button>
                )}
                {!several && range && (
                  <Button asChild size="sm" variant="ghost" title="Suggest a change">
                    <Link href={`${composeHref}&suggest=1`} aria-label="Suggest a change to these lines">
                      <PencilIcon className="size-4" />
                    </Link>
                  </Button>
                )}
                {aboutSelection > 0 && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-accent"
                    onClick={() => setPanel("selection")}
                    title="Posts about these lines"
                    aria-label={`${aboutSelection} posts about these lines`}
                  >
                    <ReplyIcon className="size-4" />
                    <span className="tabular-nums">{aboutSelection}</span>
                  </Button>
                )}
                {!several && range && (
                  <>
                    <SaveLines
                      key={`${range.start}-${range.end}`}
                      owner={owner}
                      repo={repo}
                      sha={sha}
                      refName={refName}
                      path={path}
                      start={range.start}
                      end={range.end}
                    />
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setHistory("lines")}
                      title="Who last changed these lines"
                      aria-label="Who last changed these lines"
                    >
                      <HistoryIcon className="size-4" />
                    </Button>
                    <CopyLinesImage
                      key={`img-${range.start}-${range.end}`}
                      owner={owner}
                      repo={repo}
                      sha={sha}
                      path={path}
                      start={range.start}
                      end={range.end}
                    />
                  </>
                )}
                {pickHere && !several && range && (
                  <Button
                    size="sm"
                    variant="outline"
                    title={`Add these lines to ${pick!.title}`}
                    onClick={() => {
                      finishTourPick(readerBlobUrl(owner, repo, sha, path, range));
                      router.push(`${pick!.home}#add-step`);
                    }}
                  >
                    <TourIcon className="size-4" />
                    <span className="max-sm:sr-only">Add to tour</span>
                  </Button>
                )}
                {addHref && (
                  <Button asChild size="sm" variant="outline" title="Add these lines to the post you're writing">
                    <Link href={addHref}>
                      <PlusIcon />
                      <span className="max-sm:sr-only">Add to post</span>
                    </Link>
                  </Button>
                )}
              </>
            )}
            <Button
              size="sm"
              variant="ghost"
              onClick={async () => {
                const url = new URL(
                  `${readerBlobUrl(owner, repo, sha, path)}#${formatLineHashes(all)}`,
                  window.location.origin,
                );
                await navigator.clipboard.writeText(url.toString());
                setCopied(true);
                setTimeout(() => setCopied(false), 1600);
              }}
              title="Copy a permanent link to these lines"
            >
              <Link2Icon />
              <span className="max-sm:sr-only">{copied ? "Copied" : "Permalink"}</span>
            </Button>
            <Button asChild size="sm" variant="ghost" title="Open on GitHub">
              {/* GitHub links one range: the whole span when there are several. */}
              <a
                href={githubBlobUrl(owner, repo, sha, path, { start: first.start, end: lastRange.end })}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Open on GitHub"
              >
                <ExternalLinkIcon />
                <span className="max-sm:sr-only">GitHub</span>
              </a>
            </Button>
            <Button size="icon" variant="ghost" className="size-8" aria-label="Clear selection" onClick={clearAll}>
              <Cross2Icon />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
