"use client";

import { Cross2Icon, FileTextIcon, MagnifyingGlassIcon } from "@radix-ui/react-icons";
import { useEffect, useMemo, useRef, useState } from "react";
import { RepoIcon } from "@/components/ui/action-icons";
import { parseGitHubRepoInput, rankPaths } from "@/lib/source";
import { cn } from "@/lib/utils";
import { SuggestInput } from "@/components/ui/suggest-input";
import { useRepoSuggestions } from "./github-suggest";

/** A repository the picker can list, at the commit Write's code is pinned to (or null: the default branch). */
export type PickerRepo = { owner: string; repo: string; sha: string | null };

type Listing = { owner: string; repo: string; sha: string; paths: string[]; truncated: boolean };

// Listings already loaded in this tab, by `owner/repo@sha`.
const loaded = new Map<string, Promise<Listing>>();

export function listFiles(r: PickerRepo): Promise<Listing> {
  const key = `${r.owner}/${r.repo}@${r.sha ?? ""}`.toLowerCase();
  let p = loaded.get(key);
  if (!p) {
    p = fetch(`/api/repos/${r.owner}/${r.repo}/files${r.sha ? `?ref=${r.sha}` : ""}`).then(async (res) => {
      const body = (await res.json()) as Listing & { error?: string };
      if (!res.ok) throw new Error(body.error ?? "Couldn't list that repository's files.");
      return body;
    });
    p.catch(() => loaded.delete(key));
    loaded.set(key, p);
  }
  return p;
}

/**
 * Write's quick file picker (F18): ⌘K or the find icon. Lists the files of
 * a repository the post already quotes (or one typed as `owner/repo`),
 * filtered as you type. Choosing one opens it in the reader, where the
 * selection's "Add to post" brings the lines back.
 */
export function FilePicker({
  repos,
  open,
  onClose,
  onPick,
}: {
  repos: PickerRepo[];
  open: boolean;
  onClose: () => void;
  onPick: (repo: { owner: string; repo: string; sha: string }, path: string) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const queryRef = useRef<HTMLInputElement>(null);
  const [chosen, setChosen] = useState(0);
  const [typed, setTyped] = useState("");
  const [typedRepo, setTypedRepo] = useState<PickerRepo | null>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [listing, setListing] = useState<Listing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const repo = repos.length > 0 ? (repos[chosen] ?? repos[0]!) : typedRepo;
  const repoSuggest = useRepoSuggestions(repos.length === 0 ? typed : "");

  /** Lists a typed or suggested `owner/repo`. */
  function choose(value: string) {
    const r = parseGitHubRepoInput(value);
    if (!r) return setError("Give a repository as owner/repo.");
    setTypedRepo({ ...r, sha: null });
    setError(null);
    // The filter is disabled until a repository is chosen; focus it once enabled.
    setTimeout(() => queryRef.current?.focus(), 0);
  }

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  useEffect(() => {
    if (!open || !repo) return;
    let live = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a new repository clears the old list
    setListing(null);
    setError(null);
    listFiles(repo).then(
      (l) => live && setListing(l),
      (e: Error) => live && setError(e.message),
    );
    return () => {
      live = false;
    };
  }, [open, repo?.owner, repo?.repo, repo?.sha]); // eslint-disable-line react-hooks/exhaustive-deps

  const results = useMemo(() => (listing ? rankPaths(listing.paths, query, 50) : []), [listing, query]);

  function pick(path: string) {
    if (!listing) return;
    onPick({ owner: listing.owner, repo: listing.repo, sha: listing.sha }, path);
  }

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      aria-label="Find a file"
      className="mx-auto mt-[12vh] mb-auto w-[min(94vw,560px)] overflow-visible rounded-xl border border-line bg-surface p-0 text-ink shadow-[0_8px_30px_rgba(0,0,0,0.18)] backdrop:bg-black/40"
    >
      {repos.length > 1 && (
        <div className="flex gap-1.5 overflow-x-auto border-b border-line px-3 py-2">
          {repos.map((r, i) => (
            <button
              key={`${r.owner}/${r.repo}`}
              type="button"
              onClick={() => {
                setChosen(i);
                setActive(0);
              }}
              className={cn(
                "flex h-7 shrink-0 items-center gap-1.5 rounded-full border px-2.5 font-mono text-[12px]",
                i === chosen ? "border-accent bg-accent-soft text-accent" : "border-line text-ink-2 hover:text-ink",
              )}
            >
              <RepoIcon className="size-3.5" />
              {r.owner}/{r.repo}
            </button>
          ))}
        </div>
      )}
      {repos.length === 0 && (
        <form
          className="flex items-center gap-2 border-b border-line px-3 py-2"
          onSubmit={(e) => {
            e.preventDefault();
            choose(typed);
          }}
        >
          <RepoIcon className="size-4 shrink-0 text-ink-3" />
          <SuggestInput
            value={typed}
            onChange={setTyped}
            onPick={(value) => choose(value)}
            suggestions={repoSuggest.suggestions}
            loading={repoSuggest.loading}
            empty="No public repository matches."
            placeholder="owner/repo"
            aria-label="Repository"
            autoFocus={!typedRepo}
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            className="w-full bg-transparent py-1 font-mono text-[16px] outline-none placeholder:text-ink-3 sm:text-[13px]"
          />
        </form>
      )}
      <div className="flex items-center gap-2 border-b border-line px-3">
        <MagnifyingGlassIcon className="size-4 shrink-0 text-ink-3" />
        <input
          ref={queryRef}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((a) => Math.min(a + 1, results.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(a - 1, 0));
            } else if (e.key === "Enter" && results[active]) {
              e.preventDefault();
              pick(results[active]!);
            }
          }}
          placeholder="Find a file"
          aria-label="Find a file"
          aria-controls="file-picker-results"
          autoFocus={repos.length > 0 || !!typedRepo}
          disabled={!repo}
          className="h-11 min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-ink-3 disabled:opacity-50"
        />
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="-mr-1 grid size-8 place-items-center rounded-full text-ink-3 hover:bg-sunken hover:text-ink"
        >
          <Cross2Icon />
        </button>
      </div>
      <ul
        id="file-picker-results"
        role="listbox"
        aria-label="Files"
        className="max-h-[min(56vh,420px)] overflow-y-auto py-1"
      >
        {error && <li className="px-4 py-6 text-center text-[13px] text-danger">{error}</li>}
        {!error && repo && !listing && (
          <li role="status" aria-label="Loading files" className="space-y-2 px-4 py-3">
            {[70, 55, 80, 45].map((w) => (
              <span key={w} className="block h-4 animate-pulse rounded bg-sunken" style={{ width: `${w}%` }} />
            ))}
          </li>
        )}
        {listing && results.length === 0 && (
          <li className="px-4 py-6 text-center text-[13px] text-ink-3">No files match.</li>
        )}
        {results.map((path, i) => {
          const slash = path.lastIndexOf("/");
          return (
            <li key={path} role="option" aria-selected={i === active}>
              <button
                type="button"
                onMouseMove={() => setActive(i)}
                onClick={() => pick(path)}
                className={cn(
                  "flex w-full min-w-0 items-center gap-2.5 px-4 py-1.5 text-left font-mono text-[13px]",
                  i === active && "bg-sunken",
                )}
              >
                <FileTextIcon className="shrink-0 text-ink-3" />
                <span className="min-w-0 truncate font-medium text-ink">{path.slice(slash + 1)}</span>
                {slash > 0 && <span className="min-w-0 shrink-[3] truncate text-ink-3">{path.slice(0, slash)}</span>}
              </button>
            </li>
          );
        })}
      </ul>
      {listing?.truncated && (
        <p className="border-t border-line px-4 py-2 text-[12px] text-ink-3">
          A large repository: only some of its files are listed.
        </p>
      )}
    </dialog>
  );
}
