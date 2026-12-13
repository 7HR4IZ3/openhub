"use client";

import { Cross2Icon, FileTextIcon } from "@radix-ui/react-icons";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ChangeIcon, HistoryIcon } from "@/components/ui/action-icons";
import { Avatar } from "@/components/ui/avatar";
import { Skeleton } from "@/components/ui/skeleton";
import type { FileCommit, LinesCommit } from "@/lib/history";
import { composeSearch, formatChangeParam, formatLineLabel, readerBlobUrl, type LineRange } from "@/lib/source";
import { cn, timeAgo } from "@/lib/utils";

type Target = { owner: string; repo: string; sha: string; path: string };

type State =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "file"; commits: FileCommit[]; more: boolean; page: number; loadingMore: boolean }
  | { status: "lines"; commits: LinesCommit[] };

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error ?? "Couldn't load the history.");
  return data;
}

/**
 * A file's history (F44): the commits that changed it, newest first, or,
 * with `lines`, who last changed those lines (blame). A side panel from md
 * up, a bottom sheet on phones. Each commit opens the file as it was, or
 * starts a post about that commit's change to the file.
 */
export function HistoryPanel({
  target,
  lines,
  open,
  onClose,
  onShowFile,
}: {
  target: Target;
  /** Blame these lines; null for the whole file's history. */
  lines: LineRange | null;
  open: boolean;
  onClose: () => void;
  onShowFile: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [state, setState] = useState<State>({ status: "loading" });
  const { owner, repo, sha, path } = target;
  const key = `${owner}/${repo}/${sha}/${path}/${lines ? `${lines.start}-${lines.end}` : ""}`;
  const [loaded, setLoaded] = useState<string | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  useEffect(() => {
    if (!open || loaded === key) return;
    let live = true;
    const base = `/api/repos/${owner}/${repo}`;
    const q = new URLSearchParams({ sha, path });
    const load = lines
      ? getJson<{ commits: LinesCommit[] }>(
          `${base}/blame?${q}&${new URLSearchParams({ start: String(lines.start), end: String(lines.end) })}`,
        ).then((d): State => ({ status: "lines", commits: d.commits }))
      : getJson<{ commits: FileCommit[]; more: boolean }>(`${base}/history?${q}`).then((d): State => ({
          status: "file",
          commits: d.commits,
          more: d.more,
          page: 1,
          loadingMore: false,
        }));
    // Reset through the promise chain so the effect itself never sets state synchronously.
    Promise.resolve()
      .then(() => live && setState({ status: "loading" }))
      .then(() => load)
      .then((s) => {
        if (!live) return;
        setState(s);
        setLoaded(key);
      })
      .catch((e: unknown) => live && setState({ status: "error", message: errorText(e) }));
    return () => {
      live = false;
    };
  }, [open, key, loaded, owner, repo, sha, path, lines]);

  async function more() {
    if (state.status !== "file" || state.loadingMore) return;
    setState({ ...state, loadingMore: true });
    try {
      const next = await getJson<{ commits: FileCommit[]; more: boolean }>(
        `/api/repos/${owner}/${repo}/history?${new URLSearchParams({ sha, path, page: String(state.page + 1) })}`,
      );
      setState({
        status: "file",
        commits: [...state.commits, ...next.commits],
        more: next.more,
        page: state.page + 1,
        loadingMore: false,
      });
    } catch {
      setState({ ...state, loadingMore: false });
    }
  }

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      aria-label={lines ? "Who changed these lines" : "History of this file"}
      className={cn(
        "max-h-none max-w-none overflow-hidden border-line bg-surface p-0 text-ink backdrop:bg-black/40",
        "mx-0 mt-auto mb-0 h-[min(85dvh,720px)] w-full rounded-t-2xl border-t",
        "md:mt-0 md:mr-0 md:ml-auto md:h-dvh md:w-[420px] md:rounded-none md:border-t-0 md:border-l",
      )}
    >
      <div className="flex h-full flex-col">
        <div className="flex h-12 shrink-0 items-center gap-2 border-b border-line pr-2 pl-4">
          <HistoryIcon className="size-[18px] text-ink-3" />
          <h2 className="text-[15px] font-semibold">History</h2>
          {lines && (
            <button
              type="button"
              onClick={onShowFile}
              className="flex items-center gap-1 rounded-full bg-sunken px-2.5 py-1 font-mono text-[12px] text-ink-2 hover:text-ink"
              title="Show the whole file's history"
            >
              {formatLineLabel(lines)}
              <Cross2Icon className="size-3" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="ml-auto rounded-full p-2 text-ink-3 hover:bg-sunken hover:text-ink"
            aria-label="Close"
          >
            <Cross2Icon />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[env(safe-area-inset-bottom)]">
          {state.status === "loading" && (
            <div className="space-y-4 p-4" aria-hidden>
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="flex gap-3">
                  <Skeleton className="size-8 rounded-full" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-3.5 w-4/5" />
                    <Skeleton className="h-3 w-1/3" />
                  </div>
                </div>
              ))}
            </div>
          )}
          {state.status === "error" && (
            <p role="alert" className="px-4 py-10 text-center text-sm text-ink-2">
              {state.message}
            </p>
          )}
          {state.status === "lines" && (
            <>
              <p className="border-b border-line px-4 py-2 text-[13px] text-ink-3">Last changed in</p>
              {state.commits.length === 0 && <p className="px-4 py-10 text-center text-sm text-ink-3">No commits.</p>}
              {state.commits.map((c) => (
                <CommitRow key={c.commit.sha} target={target} commit={c.commit} lines={c.lines} />
              ))}
            </>
          )}
          {state.status === "file" && (
            <>
              {state.commits.length === 0 && <p className="px-4 py-10 text-center text-sm text-ink-3">No commits.</p>}
              {state.commits.map((c) => (
                <CommitRow key={c.sha} target={target} commit={c} lines={null} />
              ))}
              {state.more && (
                <button
                  type="button"
                  onClick={() => void more()}
                  disabled={state.loadingMore}
                  className="w-full py-3 text-[14px] font-medium text-accent hover:bg-sunken/60 disabled:opacity-60"
                >
                  {state.loadingMore ? "Loading…" : "Older commits"}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </dialog>
  );
}

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : "Couldn't load the history.";
}

const ROW_ACTION = "grid size-8 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-sunken hover:text-ink";

function CommitRow({
  target: { owner, repo, path },
  commit,
  lines,
}: {
  target: Target;
  commit: FileCommit;
  lines: { start: number; end: number }[] | null;
}) {
  const who = commit.author.login ?? commit.author.name ?? "unknown";
  const when = Date.parse(commit.date);
  const post = `/compose?${composeSearch({
    parts: [[]],
    change: formatChangeParam({ owner, repo, base: null, head: commit.sha }),
    file: path,
  })}`;
  return (
    <div className="flex gap-3 border-b border-line px-4 py-3">
      <Avatar src={commit.author.avatarUrl} name={who} size={32} />
      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 text-[14px] leading-snug font-medium break-words">
          {commit.headline || "(no message)"}
        </p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[12px] text-ink-3">
          {commit.author.login ? (
            <span className="truncate">@{commit.author.login}</span>
          ) : (
            <span className="truncate">{who}</span>
          )}
          {Number.isFinite(when) && <time dateTime={commit.date}>{timeAgo(when)}</time>}
          <span className="font-mono">{commit.sha.slice(0, 7)}</span>
          {lines && (
            <span className="font-mono text-ink-2">
              {lines.map((l) => formatLineLabel(l).replace(/^lines? /, "")).join(", ")}
            </span>
          )}
        </p>
      </div>
      <div className="-mr-1.5 flex shrink-0 items-start gap-0.5">
        <Link
          href={readerBlobUrl(owner, repo, commit.sha, path)}
          className={ROW_ACTION}
          title="The file at this commit"
          aria-label={`The file at ${commit.sha.slice(0, 7)}`}
        >
          <FileTextIcon />
        </Link>
        <Link
          href={post}
          className={ROW_ACTION}
          title="Post this commit's change to the file"
          aria-label={`Post the change in ${commit.sha.slice(0, 7)}`}
        >
          <ChangeIcon className="size-4" />
        </Link>
      </div>
    </div>
  );
}
