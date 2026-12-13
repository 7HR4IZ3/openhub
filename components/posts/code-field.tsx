"use client";

import { Cross2Icon } from "@radix-ui/react-icons";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { CodeIcon, RepoIcon } from "@/components/ui/action-icons";
import { SuggestInput, type Suggestion } from "@/components/ui/suggest-input";
import {
  formatCodeInput,
  MAX_POST_LINES,
  parseCodeInput,
  rankPaths,
  type CodeInput,
  type LineRange,
} from "@/lib/source";
import { cn } from "@/lib/utils";
import { CodeSnippet } from "./code-snippet";
import { listFiles } from "./file-picker";
import { useDebounced, useRepoSuggestions } from "./github-suggest";
import type { SourceRef } from "./source-card";

type FileText = {
  owner: string;
  repo: string;
  commitSha: string;
  ref: string | null;
  path: string;
  language: string;
  license: string | null;
  lineCount: number;
  text: string;
};

// Files already loaded in this tab, by `owner/repo@ref/path`.
const files = new Map<string, Promise<FileText>>();

function loadFile(c: CodeInput & { path: string }): Promise<FileText> {
  const key = `${c.owner}/${c.repo}@${c.ref ?? ""}/${c.path}`.toLowerCase();
  let p = files.get(key);
  if (!p) {
    const q = new URLSearchParams({ path: c.path, ...(c.ref ? { ref: c.ref } : {}) });
    p = fetch(`/api/repos/${c.owner}/${c.repo}/file?${q}`).then(async (res) => {
      const body = (await res.json()) as FileText & { error?: string };
      if (!res.ok) throw new Error(body.error ?? "Couldn't load that file.");
      return body;
    });
    p.catch(() => files.delete(key));
    files.set(key, p);
  }
  return p;
}

/**
 * Adds code to a post from one field: type a repository, then a file, then
 * lines (`owner/repo/path/to/file.ts:10-24`), with suggestions at each step,
 * or paste a GitHub link. Once a file is known it shows below, and lines can
 * be picked by tapping: the first tap starts the range, the second ends it.
 */
export function CodeField({
  onAdd,
  onCancel,
  initial = "",
  known = [],
  action = "Add",
  embedded = false,
  className,
}: {
  onAdd: (source: SourceRef) => void;
  onCancel: () => void;
  initial?: string;
  /** Repositories the post already quotes, suggested first. */
  known?: { owner: string; repo: string }[];
  /** The button's label: Add, or Edit in Write's change panel. */
  action?: string;
  /** Inside another panel: no border of its own and no close button. */
  embedded?: boolean;
  className?: string;
}) {
  const [value, setValue] = useState(initial);
  const parsed = parseCodeInput(value);
  const settled = useDebounced(value, 200);
  const at = parseCodeInput(settled);
  const atRepo = parsed && parsed.path === null;

  // Step 1: the repository.
  const repoHits = useRepoSuggestions(atRepo || !parsed ? value.replace(/\/$/, "") : "", known);

  // Step 2: the file, from the repository's file list.
  const [listing, setListing] = useState<{ key: string; paths: string[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const repoKey = at && at.path !== null ? `${at.owner}/${at.repo}@${at.ref ?? ""}` : null;
  useEffect(() => {
    if (!at || at.path === null || !repoKey) return;
    let live = true;
    listFiles({ owner: at.owner, repo: at.repo, sha: at.ref })
      .then((l) => live && setListing({ key: repoKey, paths: l.paths }))
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [repoKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const paths = listing && listing.key === repoKey ? listing.paths : null;
  const exactFile = !!parsed?.path && !!paths?.includes(parsed.path);

  // Step 3: the file's text, to pick lines from.
  const [file, setFile] = useState<{ key: string; data: FileText } | null>(null);
  const fileKey = parsed && exactFile ? `${parsed.owner}/${parsed.repo}@${parsed.ref ?? ""}/${parsed.path}` : null;
  useEffect(() => {
    if (!parsed || !exactFile || !fileKey) return;
    let live = true;
    loadFile({ ...parsed, path: parsed.path! })
      .then((data) => live && setFile({ key: fileKey, data }))
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [fileKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = file && file.key === fileKey ? file.data : null;

  // When a file opens with lines already chosen (a pasted link), show them.
  const box = useRef<HTMLDivElement>(null);
  const openedAt = shown ? fileKey : null;
  useEffect(() => {
    const start = parseCodeInput(value)?.lines?.start;
    const el = box.current;
    if (!openedAt || !el || !start) return;
    // Wait a frame for the lines to render.
    const id = requestAnimationFrame(() => {
      const line = el.querySelectorAll<HTMLElement>(".line")[start - 1];
      if (line) el.scrollTop = line.offsetTop - el.clientHeight / 3;
    });
    return () => cancelAnimationFrame(id);
  }, [openedAt]); // eslint-disable-line react-hooks/exhaustive-deps

  const suggestions: Suggestion[] = useMemo(() => {
    if (!parsed || parsed.path === null) {
      return repoHits.suggestions.map((s) => ({ ...s, value: `${s.value}/` }));
    }
    if (!paths || exactFile) return [];
    const base = formatCodeInput({ ...parsed, path: null, lines: null });
    return rankPaths(paths, parsed.path, 8).map((p) => ({
      value: `${base}/${p}`,
      label: (
        <span className="font-mono text-[13px]">
          {p.includes("/") && <span className="text-ink-3">{p.slice(0, p.lastIndexOf("/") + 1)}</span>}
          {p.slice(p.lastIndexOf("/") + 1)}
        </span>
      ),
    }));
  }, [parsed, paths, exactFile, repoHits.suggestions]);

  const lines = parsed?.lines ?? null;
  const tooLong = !!lines && lines.end - lines.start + 1 > MAX_POST_LINES;
  const outside = !!lines && !!shown && lines.end > shown.lineCount;
  const ready = !!shown && !!lines && !tooLong && !outside;

  const setLines = (range: LineRange | null) => parsed && setValue(formatCodeInput({ ...parsed, lines: range }));
  const [extending, setExtending] = useState(false);
  function tapLine(line: number, extend: boolean) {
    if (lines && (extending || extend)) {
      setLines({ start: Math.min(lines.start, line), end: Math.max(lines.start, line) });
      setExtending(false);
    } else {
      setLines({ start: line, end: line });
      setExtending(true);
    }
  }

  function add() {
    if (!ready || !shown || !lines) return;
    const code = shown.text
      .split("\n")
      .slice(lines.start - 1, lines.end)
      .join("\n");
    onAdd({
      owner: shown.owner,
      repo: shown.repo,
      commitSha: shown.commitSha,
      ref: shown.ref,
      path: shown.path,
      startLine: lines.start,
      endLine: lines.end,
      language: shown.language,
      code,
      license: shown.license,
    });
  }

  const hint = !parsed
    ? "Type a repository, like tokio-rs/mini-redis, or paste a GitHub link."
    : parsed.path === null
      ? "Then a / and the file."
      : !exactFile
        ? paths
          ? "Choose a file."
          : "Loading files…"
        : !lines
          ? "Tap a line to start, tap another to end, or type :10-24."
          : tooLong
            ? `Up to ${MAX_POST_LINES} lines.`
            : outside
              ? `The file has ${shown?.lineCount} lines.`
              : extending
                ? "Tap the last line, or Add."
                : `Lines ${lines.start}–${lines.end}.`;
  const label = action === "Add" ? "Code to add" : "Code to edit";

  return (
    <div className={cn(!embedded && "rounded-xl border border-line bg-surface", className)}>
      <div className={cn("flex items-center gap-2 py-2", embedded ? "px-0" : "px-3")}>
        {parsed?.path ? (
          <CodeIcon className="size-4 shrink-0 text-ink-3" />
        ) : (
          <RepoIcon className="size-4 shrink-0 text-ink-3" />
        )}
        <SuggestInput
          value={value}
          onChange={(v) => {
            setValue(v);
            setError(null);
          }}
          suggestions={suggestions}
          loading={repoHits.loading || (parsed?.path != null && !paths && !error)}
          autoFocus
          aria-label={`${label}: repository, file and lines`}
          placeholder="owner/repo/path/to/file.ts:10-24"
          spellCheck={false}
          onKeyDown={(e) => {
            if (e.key === "Escape") onCancel();
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
          className="h-8 w-full bg-transparent font-mono text-[16px] placeholder:text-ink-3 focus:outline-none sm:text-[13px]"
        />
        {!embedded && (
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close"
            className="grid size-8 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-sunken hover:text-ink"
          >
            <Cross2Icon />
          </button>
        )}
      </div>
      {shown && (
        <div
          ref={box}
          className={cn(
            "relative max-h-72 overflow-auto border-t border-line [&_.line]:cursor-pointer",
            embedded && "rounded-lg border",
          )}
          onClick={(e) => {
            const line = (e.target as HTMLElement).closest<HTMLElement>(".line");
            if (!line) return;
            const all = e.currentTarget.querySelectorAll(".line");
            const index = Array.prototype.indexOf.call(all, line);
            if (index >= 0) tapLine(index + 1, e.shiftKey);
          }}
        >
          <CodeSnippet code={shown.text} language={shown.language} selected={lines} />
        </div>
      )}
      <div
        className={cn(
          "flex items-center justify-between gap-3 py-2",
          embedded ? "pt-2 pb-0" : "border-t border-line px-3",
        )}
      >
        <p className={cn("text-[13px]", error || tooLong || outside ? "text-danger" : "text-ink-3")} aria-live="polite">
          {error ?? hint}
        </p>
        <Button type="button" size="sm" disabled={!ready} onClick={add}>
          {action}
        </Button>
      </div>
    </div>
  );
}
