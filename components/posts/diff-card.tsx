"use client";

import { ExternalLinkIcon, FileTextIcon } from "@radix-ui/react-icons";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import type { PostDiff } from "@/convex/schema";
import { ShowMore } from "@/components/ui/show-more";
import { CardActions, CardMeta } from "./source-card";
import { parsePatch, readerBlobUrl, shortSha, type LineRange } from "@/lib/source";
import { cn } from "@/lib/utils";

export type DiffView = Omit<PostDiff, "provider">;

function githubChangeUrl(d: DiffView): string {
  return d.baseSha
    ? `https://github.com/${d.owner}/${d.repo}/compare/${d.baseSha}...${d.fork ? `${d.fork.owner}:${d.fork.repo}:` : ""}${d.headSha}`
    : `https://github.com/${d.owner}/${d.repo}/commit/${d.headSha}`;
}

/**
 * One file's change in a post: the file and its `+n −m` above a unified
 * diff, added lines on `added`, removed on `removed`, hunks in a sunken
 * band; the commits and licence in the header, or below it on phones.
 */
export function DiffCard({
  diff,
  collapseAfter = 16,
  className,
  actions,
  selected = null,
  onRowClick,
}: {
  diff: DiffView;
  collapseAfter?: number;
  className?: string;
  /** Buttons at the end of the header, after a divider. */
  actions?: React.ReactNode;
  /** Rows to highlight (`patchRows` numbering: hunk headers don't count). */
  selected?: LineRange | null;
  /** Makes rows selectable, as in the reader's compare view: the numbers with a mouse, the whole row by touch. */
  onRowClick?: (row: number, how: { shift: boolean; touch: boolean }) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const pointer = useRef("mouse");
  const rows = useMemo(() => {
    let n = 0;
    return parsePatch(diff.patch).map((line) => ({ line, row: line.kind === "hunk" ? 0 : ++n }));
  }, [diff.patch]);
  // A selection below the fold opens the diff.
  const collapsed =
    !expanded &&
    rows.length > collapseAfter + 4 &&
    !(selected && rows[collapseAfter] && selected.end >= rows[collapseAfter]!.row);
  const shown = collapsed ? rows.slice(0, collapseAfter) : rows;
  const fileName = diff.path.split("/").pop();
  const dir = diff.path.slice(0, diff.path.length - (fileName?.length ?? 0));
  const meta = (
    <>
      <span title={diff.baseSha ? `${diff.baseSha}...${diff.headSha}` : diff.headSha}>
        {diff.baseSha
          ? `${shortSha(diff.baseSha)}…${diff.fork ? `${diff.fork.owner}:` : ""}${shortSha(diff.headSha)}`
          : `@ ${shortSha(diff.headSha)}`}
      </span>
      {diff.section && <span title="The post shows these lines of the change">part of the change</span>}
      {diff.license && <span>{diff.license}</span>}
    </>
  );
  return (
    <figure className={cn("overflow-hidden rounded-xl border border-line bg-surface", className)}>
      <figcaption className="flex items-center gap-2 border-b border-line px-3 py-2 text-[13px]">
        <FileTextIcon className="shrink-0 text-ink-3" />
        <div className="min-w-0 flex-1 truncate">
          <Link href={`/repos/${diff.owner}/${diff.repo}`} className="font-medium text-ink hover:underline">
            {diff.owner}/{diff.repo}
          </Link>
          <span className="text-ink-3"> · </span>
          <Link
            // The new version lives in the fork when the head is one.
            href={readerBlobUrl(diff.fork?.owner ?? diff.owner, diff.fork?.repo ?? diff.repo, diff.headSha, diff.path)}
            className="text-ink-2 hover:text-ink hover:underline"
            title={diff.path}
          >
            <span className="max-sm:hidden">{dir}</span>
            <span className="font-medium">{fileName}</span>
          </Link>
        </div>
        <CardMeta place="header">{meta}</CardMeta>
        <span className="shrink-0 font-mono text-[12px] tabular-nums">
          <span className="text-bug">+{diff.additions}</span> <span className="text-danger">−{diff.deletions}</span>
        </span>
        <a
          href={githubChangeUrl(diff)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-6 min-w-6 shrink-0 items-center justify-center rounded p-1 text-ink-3 hover:bg-sunken hover:text-ink"
          aria-label="Open the change on GitHub"
          title="Open on GitHub"
        >
          <ExternalLinkIcon />
        </a>
        <CardActions>{actions}</CardActions>
      </figcaption>
      <div tabIndex={0} className="overflow-x-auto font-mono text-[13px] leading-[1.6]">
        <table className="w-full border-collapse">
          <tbody
            onPointerDown={(e) => {
              pointer.current = e.pointerType;
            }}
            onClick={
              onRowClick
                ? (e) => {
                    const tr = (e.target as HTMLElement).closest<HTMLElement>("tr[data-row]");
                    if (!tr) return;
                    const touch = pointer.current !== "mouse";
                    // With a mouse only the numbers select, so the code stays copyable.
                    if (!touch && !(e.target as HTMLElement).closest("td[data-num]")) return;
                    onRowClick(Number(tr.dataset.row), { shift: e.shiftKey, touch });
                  }
                : undefined
            }
          >
            {shown.map(({ line: row, row: n }, i) =>
              row.kind === "hunk" ? (
                <tr key={i} className="bg-sunken text-ink-3">
                  <td colSpan={4} className="px-3 py-0.5 text-[12px] whitespace-pre">
                    {row.text}
                  </td>
                </tr>
              ) : (
                <tr
                  key={i}
                  data-row={n}
                  data-selected={selected && n >= selected.start && n <= selected.end ? "" : undefined}
                  className={cn(
                    row.kind === "add" && "bg-added",
                    row.kind === "del" && "bg-removed",
                    onRowClick && "diff-selectable",
                  )}
                >
                  <td data-num className="w-0 pl-3 text-right text-ink-3 tabular-nums select-none">
                    {row.oldLine ?? ""}
                  </td>
                  <td data-num className="w-0 pl-2 text-right text-ink-3 tabular-nums select-none">
                    {row.newLine ?? ""}
                  </td>
                  <td
                    className={cn(
                      "w-0 px-2 select-none",
                      row.kind === "add" ? "text-bug" : row.kind === "del" ? "text-danger" : "text-transparent",
                    )}
                    aria-label={row.kind === "add" ? "Added" : row.kind === "del" ? "Removed" : undefined}
                  >
                    {row.kind === "add" ? "+" : row.kind === "del" ? "−" : " "}
                  </td>
                  <td className="pr-3 whitespace-pre">{row.text || " "}</td>
                </tr>
              ),
            )}
          </tbody>
        </table>
      </div>
      {collapsed && <ShowMore onClick={() => setExpanded(true)} label="Show the whole change" className="py-1" />}
      <CardMeta place="footer">{meta}</CardMeta>
    </figure>
  );
}
