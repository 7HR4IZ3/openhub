"use client";

import { Cross2Icon } from "@radix-ui/react-icons";
import { useId, useRef, useState } from "react";
import { CheckIcon } from "@/components/ui/action-icons";
import { Button } from "@/components/ui/button";
import { SuggestInput } from "@/components/ui/suggest-input";
import { compareHeadTarget, parseGitHubRepoInput } from "@/lib/source";
import { cn } from "@/lib/utils";
import { useRefSuggestions, useRepoSuggestions } from "./github-suggest";

const INPUT =
  "h-9 w-full min-w-0 rounded-md border border-line bg-surface px-3 font-mono text-[16px] placeholder:text-ink-3 focus:border-line-strong focus:outline-none sm:text-[13px]";

/**
 * Write's change panel. Compare: a repository, a base and a head (a branch,
 * tag or commit; `fork-owner:branch` for a fork), whose files are listed
 * next. Each field suggests as you type: repositories (the post's first),
 * then the repository's branches and tags, or a fork's after `owner:`.
 * Edit: a GitHub link to lines, which opens them in an editor; the diff is
 * generated from what you change.
 */
export function ChangeField({
  repo: initialRepo,
  known = [],
  onCompare,
  onEdit,
  onCancel,
}: {
  /** `owner/repo` to start from, such as the excerpt already added. */
  repo: string;
  /** Repositories the post already quotes, suggested first. */
  known?: { owner: string; repo: string }[];
  onCompare: (repo: string, base: string, head: string) => void;
  onEdit: (link: string) => void;
  onCancel: () => void;
}) {
  const id = useId();
  const [mode, setMode] = useState<"compare" | "edit">("compare");
  const [repo, setRepo] = useState(initialRepo);
  const [base, setBase] = useState("");
  const [head, setHead] = useState("");
  const [link, setLink] = useState("");
  const baseRef = useRef<HTMLInputElement>(null);
  const headRef = useRef<HTMLInputElement>(null);
  const repoSuggest = useRepoSuggestions(repo, known);
  const baseSuggest = useRefSuggestions(repo, base);
  // A head in a fork (`owner:branch`) suggests the fork's branches.
  const parsedRepo = parseGitHubRepoInput(repo);
  const headTarget = parsedRepo ? compareHeadTarget(head, parsedRepo) : null;
  const headSuggest = useRefSuggestions(
    headTarget ? `${headTarget.owner}/${headTarget.repo}` : "",
    headTarget?.typed ?? "",
    headTarget?.prefix ?? "",
  );
  const ready = mode === "compare" ? !!(repo.trim() && base.trim() && head.trim()) : !!link.trim();

  function submit() {
    if (!ready) return;
    if (mode === "compare") onCompare(repo.trim(), base.trim(), head.trim());
    else onEdit(link.trim());
  }

  // A nested <form> isn't allowed inside Write's form, so Enter submits here.
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") onCancel();
    if (e.key === "Enter") {
      e.preventDefault();
      submit();
    }
  };

  return (
    <div className="mb-2 rounded-xl border border-line p-3" onKeyDown={keys}>
      <div className="flex items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Kind of change"
          className="inline-flex rounded-full bg-sunken p-0.5 text-[13px]"
        >
          {(["compare", "edit"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              onClick={() => setMode(m)}
              className={cn(
                "rounded-full px-3 py-1 font-medium transition-colors",
                mode === m ? "bg-surface text-ink shadow-sm" : "text-ink-3 hover:text-ink",
              )}
            >
              {m === "compare" ? "Compare" : "Edit"}
            </button>
          ))}
        </div>
        <span className="flex items-center gap-1">
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-8"
            onClick={onCancel}
            aria-label="Cancel"
            title="Cancel"
          >
            <Cross2Icon />
          </Button>
          <Button
            type="button"
            size="icon"
            className="size-8"
            disabled={!ready}
            onClick={submit}
            aria-label={mode === "compare" ? "Compare" : "Open the editor"}
            title={mode === "compare" ? "Compare" : "Edit"}
          >
            <CheckIcon className="size-4" active />
          </Button>
        </span>
      </div>
      {mode === "compare" ? (
        <div className="mt-3 space-y-2">
          <label htmlFor={`${id}-repo`} className="sr-only">
            Repository
          </label>
          <SuggestInput
            id={`${id}-repo`}
            value={repo}
            onChange={setRepo}
            onPick={() => baseRef.current?.focus()}
            suggestions={repoSuggest.suggestions}
            loading={repoSuggest.loading}
            empty="No public repository matches."
            placeholder="owner/repo"
            autoFocus={!initialRepo}
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            className={INPUT}
          />
          {/* Base … head side by side; stacked on phones, so neither is cut short. */}
          <div className="flex gap-2 max-sm:flex-col sm:items-center">
            <label htmlFor={`${id}-base`} className="sr-only">
              Base: a branch, tag or commit
            </label>
            <SuggestInput
              ref={baseRef}
              id={`${id}-base`}
              value={base}
              onChange={setBase}
              onPick={() => headRef.current?.focus()}
              suggestions={baseSuggest.suggestions}
              loading={baseSuggest.loading}
              placeholder={baseSuggest.defaultBranch ?? "base"}
              autoFocus={!!initialRepo}
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              className={INPUT}
            />
            <span aria-hidden className="shrink-0 font-mono text-[13px] text-ink-3 max-sm:hidden">
              …
            </span>
            <label htmlFor={`${id}-head`} className="sr-only">
              Head: a branch, tag or commit, or fork-owner:branch
            </label>
            <SuggestInput
              ref={headRef}
              id={`${id}-head`}
              value={head}
              onChange={setHead}
              suggestions={headSuggest.suggestions}
              loading={headSuggest.loading}
              align="right"
              placeholder="head or fork:branch"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              className={INPUT}
            />
          </div>
        </div>
      ) : (
        <div className="mt-3">
          <label htmlFor={`${id}-link`} className="sr-only">
            GitHub link to the lines to edit
          </label>
          <input
            id={`${id}-link`}
            type="url"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            placeholder="https://github.com/owner/repo/blob/main/file.ts#L10-L40"
            autoFocus
            className={INPUT}
          />
        </div>
      )}
    </div>
  );
}
