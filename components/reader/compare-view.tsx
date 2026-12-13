"use client";

import { ChatBubbleIcon, Cross2Icon, ExternalLinkIcon } from "@radix-ui/react-icons";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { SuggestInput } from "@/components/ui/suggest-input";
import { ChangeIcon } from "@/components/ui/action-icons";
import { DiffCard, type DiffView } from "@/components/posts/diff-card";
import { useRefSuggestions } from "@/components/posts/github-suggest";
import {
  compareHeadTarget,
  compareUrl,
  composeSearch,
  formatChangeParam,
  MAX_DIFF_LINES,
  nextSelection,
  patchRows,
  slicePatch,
  type ForkRef,
  type LineRange,
} from "@/lib/source";
import { cn } from "@/lib/utils";

const INPUT =
  "h-9 w-full min-w-0 rounded-md border border-line bg-surface px-3 font-mono text-[16px] placeholder:text-ink-3 focus:border-line-strong focus:outline-none sm:text-[13px]";

/** The two ends of a comparison, each suggesting branches and tags; the head also a fork's (`owner:branch`). */
export function CompareForm({
  owner,
  repo,
  base: initialBase,
  head: initialHead,
}: {
  owner: string;
  repo: string;
  base: string;
  head: string | null;
}) {
  const router = useRouter();
  const [base, setBase] = useState(initialBase);
  const [head, setHead] = useState(initialHead ?? "");
  const headRef = useRef<HTMLInputElement>(null);
  const full = `${owner}/${repo}`;
  const baseSuggest = useRefSuggestions(full, base);
  const target = compareHeadTarget(head, { owner, repo });
  const headSuggest = useRefSuggestions(
    target ? `${target.owner}/${target.repo}` : "",
    target?.typed ?? "",
    target?.prefix ?? "",
  );
  const ready = base.trim() !== "" && head.trim() !== "";
  const go = () => ready && router.push(compareUrl(owner, repo, base.trim(), head.trim()));

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        go();
      }}
      className="flex gap-2 border-b border-line px-3 py-3 max-sm:flex-col sm:items-center md:px-6"
    >
      <ChangeIcon className="size-[18px] shrink-0 text-ink-3 max-sm:hidden" />
      <label className="sr-only" htmlFor="compare-base">
        Base: a branch, tag or commit
      </label>
      <SuggestInput
        id="compare-base"
        value={base}
        onChange={setBase}
        onPick={() => headRef.current?.focus()}
        suggestions={baseSuggest.suggestions}
        loading={baseSuggest.loading}
        placeholder={baseSuggest.defaultBranch ?? "base"}
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        className={INPUT}
      />
      <span aria-hidden className="shrink-0 font-mono text-[13px] text-ink-3 max-sm:hidden">
        …
      </span>
      <label className="sr-only" htmlFor="compare-head">
        Head: a branch, tag or commit, or fork-owner:branch
      </label>
      <SuggestInput
        ref={headRef}
        id="compare-head"
        value={head}
        onChange={setHead}
        suggestions={headSuggest.suggestions}
        loading={headSuggest.loading}
        align="right"
        placeholder="head or fork-owner:branch"
        autoFocus={!initialHead}
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        className={INPUT}
      />
      <Button type="submit" size="sm" disabled={!ready} className="shrink-0">
        Compare
      </Button>
    </form>
  );
}

export type CompareFile = {
  path: string;
  additions: number;
  deletions: number;
  /** Null when GitHub shows no diff (binary or too large). */
  patch: string | null;
};

/**
 * A comparison's files, each as a diff whose rows can be selected like the
 * reader's lines (tap one then another on a phone; click and shift-click
 * with a mouse). A selection can be posted as a section of the change;
 * Write and the server cut it from the patch again.
 */
export function CompareFiles({
  owner,
  repo,
  baseSha,
  headSha,
  fork,
  license,
  files,
}: {
  owner: string;
  repo: string;
  baseSha: string;
  headSha: string;
  fork: ForkRef | null;
  license: string | null;
  files: CompareFile[];
}) {
  const [sel, setSel] = useState<{ path: string; range: LineRange | null; anchor: number | null; touch: boolean }>({
    path: "",
    range: null,
    anchor: null,
    touch: false,
  });
  const change = formatChangeParam({ owner, repo, base: baseSha, head: headSha, fork });
  const current = files.find((f) => f.path === sel.path) ?? null;
  const cut = useMemo(
    () => (current?.patch && sel.range ? slicePatch(current.patch, sel.range) : null),
    [current, sel.range],
  );
  const range = sel.range;
  const tooLong = !!range && range.end - range.start + 1 > MAX_DIFF_LINES;
  const postHref = (path: string, section: LineRange | null) =>
    `/compose?${composeSearch({ parts: [], changes: [{ change, file: path, section }] })}`;

  if (files.length === 0) {
    return <p className="px-6 py-16 text-center text-sm text-ink-2">These two are the same: nothing changed.</p>;
  }

  return (
    <div className="relative">
      <ul className="space-y-4 px-3 py-4 md:px-6">
        {files.map((f) => {
          const view: DiffView | null = f.patch
            ? {
                owner,
                repo,
                baseSha,
                headSha,
                ...(fork ? { fork } : {}),
                path: f.path,
                patch: f.patch,
                additions: f.additions,
                deletions: f.deletions,
                license,
              }
            : null;
          const wholeFits = !!f.patch && patchRows(f.patch).length <= MAX_DIFF_LINES;
          return (
            <li key={f.path} id={`file-${f.path}`}>
              {view ? (
                <DiffCard
                  diff={view}
                  collapseAfter={60}
                  selected={sel.path === f.path ? range : null}
                  onRowClick={(row, how) =>
                    setSel((s) => {
                      const next = nextSelection(
                        s.path === f.path ? s.range : null,
                        s.path === f.path ? s.anchor : null,
                        row,
                        how,
                      );
                      return { path: f.path, ...next, touch: how.touch };
                    })
                  }
                  actions={
                    wholeFits ? (
                      <Link
                        href={postHref(f.path, null)}
                        aria-label={`Post about the change to ${f.path}`}
                        title="Post about this file's change"
                        className="grid size-7 place-items-center rounded-full text-ink-3 transition-colors hover:bg-sunken hover:text-ink"
                      >
                        <ChatBubbleIcon />
                      </Link>
                    ) : null
                  }
                />
              ) : (
                <div className="flex items-center gap-3 rounded-xl border border-line px-3 py-2.5 text-[13px] opacity-60">
                  <span className="min-w-0 flex-1 truncate font-mono">{f.path}</span>
                  <span className="shrink-0 text-ink-3">No diff shown</span>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {range && current && (
        <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-10 flex flex-col items-center px-3 pb-1 md:bottom-4 md:pb-3">
          {sel.touch && range.start === range.end && (
            <p className="mb-1.5 rounded-full bg-ink/85 px-3 py-1 text-[12px] font-medium text-bg shadow-sm">
              Tap another line to select a range
            </p>
          )}
          <div
            role="toolbar"
            aria-label="Selected lines of the change"
            className="flex max-w-full items-center gap-1 rounded-2xl border border-line-strong bg-surface/95 p-1.5 shadow-[0_8px_30px_rgba(0,0,0,0.12)] backdrop-blur-xl"
          >
            <span className="min-w-0 truncate px-2 text-[13px] font-medium whitespace-nowrap">
              {current.path.split("/").pop()}
              {cut && (
                <span className="ml-1.5 font-mono text-[12px] tabular-nums">
                  <span className="text-bug">+{cut.additions}</span>{" "}
                  <span className="text-danger">−{cut.deletions}</span>
                </span>
              )}
            </span>
            {tooLong ? (
              <span className="px-2 text-[12px] text-ink-3">{MAX_DIFF_LINES} lines at most</span>
            ) : !cut ? (
              <span className="px-2 text-[12px] text-ink-3">Include an added or removed line</span>
            ) : (
              <Button asChild size="sm" title="Post about these lines of the change">
                <Link href={postHref(current.path, range)}>
                  <ChatBubbleIcon /> <span className="max-sm:sr-only">Discuss</span>
                </Link>
              </Button>
            )}
            <Button asChild size="sm" variant="ghost" title="Open the change on GitHub">
              <a
                href={`https://github.com/${owner}/${repo}/compare/${baseSha}...${fork ? `${fork.owner}:${fork.repo}:` : ""}${headSha}`}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Open the change on GitHub"
              >
                <ExternalLinkIcon />
              </a>
            </Button>
            <Button
              size="icon"
              variant="ghost"
              className="size-8"
              aria-label="Clear selection"
              onClick={() => setSel({ path: "", range: null, anchor: null, touch: false })}
            >
              <Cross2Icon />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

/** `+n −m` over a comparison's files, and how many there are. */
export function CompareSummary({
  files,
  base,
  head,
  className,
}: {
  files: CompareFile[];
  base: string;
  head: string;
  className?: string;
}) {
  const add = files.reduce((n, f) => n + f.additions, 0);
  const del = files.reduce((n, f) => n + f.deletions, 0);
  return (
    <p className={cn("text-[13px] text-ink-2", className)}>
      <span className="font-mono text-ink-3">
        {base}…{head}
      </span>
      <span aria-hidden> · </span>
      {files.length} {files.length === 1 ? "file" : "files"}
      <span aria-hidden> · </span>
      <span className="font-mono tabular-nums">
        <span className="text-bug">+{add}</span> <span className="text-danger">−{del}</span>
      </span>
    </p>
  );
}
