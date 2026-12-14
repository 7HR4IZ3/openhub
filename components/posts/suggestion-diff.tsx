"use client";

import { useMemo, useState } from "react";
import { ShowMore } from "@/components/ui/show-more";
import { diffLines } from "@/lib/source";
import { cn } from "@/lib/utils";

/**
 * A suggested change as a line diff: removed lines tinted red with their
 * original numbers, added lines tinted green. Plain text, so the proposal
 * is never mistaken for highlighted repository code.
 */
export function SuggestionDiff({
  original,
  proposed,
  startLine,
  collapseAfter = 14,
}: {
  original: string;
  proposed: string;
  startLine: number;
  collapseAfter?: number;
}) {
  const [expanded, setExpanded] = useState(false);
  const rows = useMemo(() => {
    let line = startLine;
    return diffLines(original, proposed).map((d) => ({ ...d, number: d.kind === "add" ? null : line++ }));
  }, [original, proposed, startLine]);
  const collapsed = !expanded && rows.length > collapseAfter + 4;
  const shown = collapsed ? rows.slice(0, collapseAfter) : rows;
  return (
    <div>
      <div tabIndex={0} className="overflow-x-auto py-2 font-mono text-[13px] leading-[1.6]">
        <table className="w-full border-collapse">
          <tbody>
            {shown.map((row, i) => (
              <tr key={i} className={cn(row.kind === "add" && "bg-added", row.kind === "del" && "bg-removed")}>
                <td className="w-0 pr-2 pl-3 text-right text-ink-3 tabular-nums select-none">{row.number ?? ""}</td>
                <td
                  className={cn(
                    "w-0 pr-2 select-none",
                    row.kind === "add" ? "text-bug" : row.kind === "del" ? "text-danger" : "text-transparent",
                  )}
                  aria-label={row.kind === "add" ? "Added" : row.kind === "del" ? "Removed" : undefined}
                >
                  {row.kind === "add" ? "+" : row.kind === "del" ? "−" : " "}
                </td>
                <td className="pr-3 whitespace-pre">{row.text || " "}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {collapsed && <ShowMore onClick={() => setExpanded(true)} label="Show the whole suggestion" className="py-1" />}
    </div>
  );
}
