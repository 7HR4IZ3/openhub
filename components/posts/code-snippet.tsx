"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { LineRange } from "@/lib/source";
import { cn } from "@/lib/utils";
import { cachedHighlight, highlightToHtml } from "./highlight-client";

function escapeHtml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function plainHtml(code: string) {
  return `<pre class="shiki"><code>${code
    .split("\n")
    .map((l) => `<span class="line">${escapeHtml(l)}</span>`)
    .join("")}</code></pre>`;
}

/** Whether a click landed in a line's number gutter (a sticky `::before`), not on its code. */
export function inGutter(e: React.MouseEvent<HTMLElement>, line: HTMLElement): boolean {
  const g = getComputedStyle(line, "::before");
  const width = parseFloat(g.width) + parseFloat(g.paddingLeft) + parseFloat(g.paddingRight);
  return e.clientX - e.currentTarget.getBoundingClientRect().left <= width;
}

/**
 * A read-only code excerpt with real line numbers. Renders plain text first
 * and swaps in syntax colour once Shiki loads.
 */
export function CodeSnippet({
  code,
  language,
  startLine = 1,
  collapseAfter,
  className,
  selected = null,
  marked = [],
  onLineClick,
  lastLine,
}: {
  code: string;
  language: string;
  startLine?: number;
  /** Show this many lines with a "Show all" control when the excerpt is longer. */
  collapseAfter?: number;
  className?: string;
  /** Lines to highlight, by their real numbers: one range or several. */
  selected?: LineRange | readonly LineRange[] | null;
  /** Lines that have line comments. */
  marked?: LineRange[];
  /** Makes the number gutter clickable, like the reader's. */
  onLineClick?: (line: number, extend: boolean) => void;
  /** The highest line number shown beside this one, so stacked pieces share a gutter. */
  lastLine?: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const lineCount = useMemo(() => code.split("\n").length, [code]);
  const collapsible = collapseAfter !== undefined && lineCount > collapseAfter + 2;
  const [expanded, setExpanded] = useState(false);
  const [html, setHtml] = useState<string | null>(() => cachedHighlight(code, language));

  // Colour only snippets near the screen: a feed of code cards would
  // otherwise tokenize every excerpt on load.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let live = true;
    const start = () => {
      highlightToHtml(code, language)
        .then((h) => live && setHtml(h))
        .catch(() => {});
    };
    if (typeof IntersectionObserver === "undefined") {
      start();
      return () => {
        live = false;
      };
    }
    const seen = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          seen.disconnect();
          start();
        }
      },
      { rootMargin: "400px 0px" },
    );
    seen.observe(el);
    return () => {
      live = false;
      seen.disconnect();
    };
  }, [code, language]);

  const gutter = String(Math.max(lastLine ?? 0, startLine + lineCount - 1)).length;
  // A selection or a comment below the fold opens the excerpt.
  const picked: readonly LineRange[] = useMemo(
    () => (!selected ? [] : Array.isArray(selected) ? selected : [selected as LineRange]),
    [selected],
  );
  const reaches = picked.some((r) => r.end - startLine + 1 > (collapseAfter ?? Infinity));
  const collapsed = collapsible && !expanded && !reaches;

  // Paint selected and commented lines; lines are numbered from `startLine` in order.
  useEffect(() => {
    const lines = box.current?.querySelectorAll<HTMLElement>(".line");
    if (!lines) return;
    lines.forEach((el, i) => {
      const n = startLine + i;
      const inside = (r: LineRange) => n >= r.start && n <= r.end;
      el.toggleAttribute("data-selected", picked.some(inside));
      el.toggleAttribute("data-commented", marked.some(inside));
    });
  }, [html, picked, marked, startLine]);

  return (
    <div className={cn("relative", className)}>
      <div
        ref={box}
        onClick={
          onLineClick
            ? (e) => {
                const line = (e.target as HTMLElement).closest<HTMLElement>(".line");
                if (!line || !inGutter(e, line)) return;
                const index = Array.prototype.indexOf.call(e.currentTarget.querySelectorAll(".line"), line);
                if (index >= 0) onLineClick(startLine + index, e.shiftKey);
              }
            : undefined
        }
        // Focusable, so a keyboard can scroll long lines sideways.
        tabIndex={0}
        className={cn(
          "code-lines overflow-x-auto py-2",
          onLineClick && "is-selectable",
          collapsed && "overflow-y-hidden",
        )}
        style={
          {
            "--line-offset": startLine - 1,
            "--gutter": `${gutter}ch`,
            maxHeight: collapsed ? `${collapseAfter! * 20 + 16}px` : undefined,
          } as React.CSSProperties
        }
        dangerouslySetInnerHTML={{ __html: html ?? plainHtml(code) }}
      />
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
            {expanded ? "Show less" : `Show all ${lineCount} lines`}
          </button>
        </div>
      )}
    </div>
  );
}
