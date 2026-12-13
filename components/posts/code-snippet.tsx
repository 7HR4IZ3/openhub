"use client";

import { useEffect, useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { highlightToHtml } from "./highlight-client";

function escapeHtml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function plainHtml(code: string) {
  return `<pre class="shiki"><code>${code
    .split("\n")
    .map((l) => `<span class="line">${escapeHtml(l)}</span>`)
    .join("")}</code></pre>`;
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
}: {
  code: string;
  language: string;
  startLine?: number;
  /** Show this many lines with a "Show all" control when the excerpt is longer. */
  collapseAfter?: number;
  className?: string;
}) {
  const lineCount = useMemo(() => code.split("\n").length, [code]);
  const collapsible = collapseAfter !== undefined && lineCount > collapseAfter + 2;
  const [expanded, setExpanded] = useState(false);
  const [html, setHtml] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    highlightToHtml(code, language)
      .then((h) => live && setHtml(h))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [code, language]);

  const gutter = String(startLine + lineCount - 1).length;
  const collapsed = collapsible && !expanded;

  return (
    <div className={cn("relative", className)}>
      <div
        className={cn("code-lines overflow-x-auto py-2", collapsed && "overflow-y-hidden")}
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
            collapsed && "absolute inset-x-0 bottom-0 bg-gradient-to-t from-surface via-surface/90 to-transparent pt-10",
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
