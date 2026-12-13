"use client";

import { ExternalLinkIcon, FileTextIcon } from "@radix-ui/react-icons";
import Link from "next/link";
import { CodeSnippet } from "./code-snippet";
import {
  formatLineLabel,
  githubBlobUrl,
  readerBlobUrl,
  shortSha,
} from "@/lib/source";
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
};

/** The code a post is about, pinned to its commit, with links back to the source. */
export function SourceCard({
  source,
  collapseAfter = 14,
  className,
}: {
  source: SourceRef;
  collapseAfter?: number;
  className?: string;
}) {
  const range = { start: source.startLine, end: source.endLine };
  const reader = readerBlobUrl(source.owner, source.repo, source.commitSha, source.path, range);
  const fileName = source.path.split("/").pop();
  const dir = source.path.slice(0, source.path.length - (fileName?.length ?? 0));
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
        <a
          href={githubBlobUrl(source.owner, source.repo, source.commitSha, source.path, range)}
          target="_blank"
          rel="noopener noreferrer"
          className="shrink-0 rounded p-1 text-ink-3 hover:bg-sunken hover:text-ink"
          aria-label="Open on GitHub"
          title="Open on GitHub"
        >
          <ExternalLinkIcon />
        </a>
      </figcaption>
      <CodeSnippet
        code={source.code}
        language={source.language}
        startLine={source.startLine}
        collapseAfter={collapseAfter}
      />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line px-3 py-1.5 font-mono text-[11px] text-ink-3">
        <span>{formatLineLabel(range)}</span>
        <span title={source.commitSha}>
          {source.ref && source.ref !== source.commitSha ? `${source.ref} @ ` : "@ "}
          {shortSha(source.commitSha)}
        </span>
        {source.license && <span>{source.license}</span>}
      </div>
    </figure>
  );
}
