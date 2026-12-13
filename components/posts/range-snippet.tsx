"use client";

import { useState } from "react";
import { rangeLines, segmentsOf, type LineRange } from "@/lib/source";
import { cn } from "@/lib/utils";
import { CodeSnippet } from "./code-snippet";
import { loadFile } from "./file-text";

/** Lines revealed per tap on a gap. */
export const GAP_STEP = 20;

/** An excerpt with several ranges of one file. */
type Ranged = {
  owner: string;
  repo: string;
  commitSha: string;
  path: string;
  language: string;
  startLine: number;
  endLine: number;
  code: string;
  ranges?: LineRange[];
};

/**
 * Several ranges of one file in one card (lines 4–7, then 15–19), each
 * with its real line numbers. Between them a row says how many lines are
 * hidden; a tap shows the next 20, fetched from the file at the same commit
 * (display only: the post keeps just its ranges).
 */
export function RangeSnippet({
  source,
  collapseAfter,
  expandable = true,
}: {
  source: Ranged;
  /** Show this many lines with "Show all" when the ranges are longer. */
  collapseAfter?: number;
  /** Whether the gaps can be opened (not in a quoted post's small card). */
  expandable?: boolean;
}) {
  const segments = segmentsOf(source);
  // Lines shown at the top of each gap, and the file once it's loaded.
  const [open, setOpen] = useState<number[]>(() => segments.map(() => 0));
  const [lines, setLines] = useState<string[] | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "failed">("idle");
  const total = rangeLines(segments);
  const collapsible = collapseAfter !== undefined && total > collapseAfter + 2;
  const [expanded, setExpanded] = useState(false);
  const collapsed = collapsible && !expanded;

  async function reveal(gap: number) {
    let text = lines;
    if (!text) {
      setState("loading");
      try {
        const file = await loadFile({
          owner: source.owner,
          repo: source.repo,
          ref: source.commitSha,
          path: source.path,
        });
        text = file.text.split("\n");
        setLines(text);
        setState("idle");
      } catch {
        setState("failed");
        return;
      }
    }
    setOpen((o) => o.map((n, i) => (i === gap ? n + GAP_STEP : n)));
  }

  return (
    <div className="relative">
      <div
        className={cn(collapsed && "overflow-hidden")}
        style={collapsed ? { maxHeight: `${collapseAfter! * 20 + 16}px` } : undefined}
      >
        {segments.map((seg, i) => {
          const next = segments[i + 1];
          const gapStart = seg.end + 1;
          const gapSize = next ? next.start - gapStart : 0;
          const shown = Math.min(open[i] ?? 0, gapSize);
          const left = gapSize - shown;
          // Revealed lines join the code around them without padding between.
          const prev = segments[i - 1];
          const joinedAbove = !!prev && !!lines && (open[i - 1] ?? 0) >= seg.start - prev.end - 1;
          return (
            <div key={seg.start}>
              <CodeSnippet
                code={seg.code}
                language={source.language}
                startLine={seg.start}
                lastLine={source.endLine}
                className={cn(
                  next && shown > 0 && lines && "[&_.code-lines]:pb-0",
                  joinedAbove && "[&_.code-lines]:pt-0",
                )}
              />
              {next && shown > 0 && lines && (
                <CodeSnippet
                  code={lines.slice(gapStart - 1, gapStart - 1 + shown).join("\n")}
                  language={source.language}
                  startLine={gapStart}
                  lastLine={source.endLine}
                  className={cn("opacity-75 [&_.code-lines]:pt-0", left === 0 ? "[&_.code-lines]:pb-0" : "")}
                />
              )}
              {next && left > 0 && (
                <GapRow
                  hidden={left}
                  state={state}
                  expandable={expandable}
                  onShow={() => void reveal(i)}
                  // Revealed lines continue from the gap's top; the rest stay hidden.
                  from={gapStart + shown}
                />
              )}
            </div>
          );
        })}
      </div>
      {collapsible && (
        <div
          className={cn(
            "flex justify-center",
            collapsed &&
              "absolute inset-x-0 bottom-0 bg-gradient-to-t from-surface via-surface/90 to-transparent pt-10",
          )}
        >
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            className="mb-2 rounded-md px-3 py-1.5 text-[13px] font-medium text-ink-2 hover:bg-sunken hover:text-ink"
          >
            {expanded ? "Show less" : `Show all ${total} lines`}
          </button>
        </div>
      )}
    </div>
  );
}

function GapRow({
  hidden,
  from,
  state,
  expandable,
  onShow,
}: {
  hidden: number;
  from: number;
  state: "idle" | "loading" | "failed";
  expandable: boolean;
  onShow: () => void;
}) {
  const step = Math.min(GAP_STEP, hidden);
  const label = `${hidden} ${hidden === 1 ? "line" : "lines"} hidden`;
  if (!expandable) {
    return (
      <div className="flex h-7 items-center gap-2 border-y border-dashed border-line bg-sunken/60 px-3 font-mono text-[12px] text-ink-3">
        <span aria-hidden>⋯</span>
        {label}
      </div>
    );
  }
  return (
    <button
      type="button"
      onClick={onShow}
      disabled={state === "loading"}
      title={`Show lines ${from}–${from + step - 1}`}
      className="flex h-8 w-full items-center gap-2 border-y border-dashed border-line bg-sunken/60 px-3 text-left text-[12px] text-ink-2 transition-colors hover:bg-sunken hover:text-ink disabled:opacity-60"
    >
      <UnfoldIcon className="size-[14px] shrink-0 text-ink-3" />
      <span className="font-medium">
        {state === "failed"
          ? "Couldn't load the lines. Try again"
          : state === "loading"
            ? "Loading…"
            : `Show ${step === hidden ? (hidden === 1 ? "1 more line" : `${hidden} more lines`) : `${step} more lines`}`}
      </span>
      {step < hidden && <span className="ml-auto font-mono text-ink-3 tabular-nums">{label}</span>}
    </button>
  );
}

/** Two arrows pulling apart: lines folded between two ranges. */
function UnfoldIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={className}
    >
      <path d="M12 3v6M9 6l3 3 3-3M12 21v-6M9 18l3-3 3 3M4 12h16" />
    </svg>
  );
}
