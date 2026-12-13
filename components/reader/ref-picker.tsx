"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { BranchIcon, CheckIcon, ChangeIcon, ChevronDownIcon } from "@/components/ui/action-icons";
import { loadRefs, type Refs } from "@/components/posts/github-suggest";
import { compareUrl, rankRefs, readerBlobUrl, readerTreeUrl, shortSha } from "@/lib/source";
import { cn } from "@/lib/utils";

/**
 * The reader's branch and tag picker (F45), in the path bar: the ref being
 * read, and a panel to find another branch or tag and read the same file or
 * folder there, or to compare this ref with another.
 */
export function RefPicker({
  owner,
  repo,
  refName,
  sha,
  mode,
  path,
}: {
  owner: string;
  repo: string;
  refName: string;
  sha: string;
  mode: "tree" | "blob";
  path: string;
}) {
  const id = useId();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [refs, setRefs] = useState<Refs | null | undefined>(undefined);
  const [active, setActive] = useState(0);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open || refs !== undefined) return;
    let live = true;
    loadRefs(owner, repo).then((r) => live && setRefs(r));
    return () => {
      live = false;
    };
  }, [open, refs, owner, repo]);

  // Close on a click outside or Escape.
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  const isSha = refName === sha;
  const label = isSha ? shortSha(sha) : refName;
  const hrefFor = (ref: string) =>
    mode === "blob" ? readerBlobUrl(owner, repo, ref, path) : readerTreeUrl(owner, repo, ref, path || undefined);
  const list = refs ? rankRefs(refs.refs, typed, refs.defaultBranch, 40) : [];

  function choose(ref: string) {
    setOpen(false);
    setTyped("");
    if (ref !== refName) router.push(hrefFor(ref));
  }

  return (
    // On phones the panel hangs from the whole path bar (a sticky, so positioned), not the button.
    <div ref={box} className="shrink-0 sm:relative">
      <button
        type="button"
        onClick={() => {
          setOpen((o) => !o);
          setActive(0);
        }}
        aria-expanded={open}
        aria-controls={`${id}-panel`}
        aria-label={`Reading ${isSha ? "commit" : ""} ${label}${isSha ? "" : ` at ${shortSha(sha)}`}. Switch branch or tag`}
        title={`Reading ${refName === sha ? sha : `${refName} @ ${sha}`}`}
        className={cn(
          "flex h-8 max-w-[9rem] items-center gap-1.5 rounded-full border border-line px-2.5 font-mono text-[12px] text-ink-2 transition-colors hover:border-line-strong hover:text-ink sm:max-w-[14rem]",
          open && "border-line-strong text-ink",
        )}
      >
        <BranchIcon className="size-[14px] shrink-0" />
        <span className="min-w-0 truncate">{label}</span>
        {!isSha && <span className="text-ink-3 max-md:hidden">@ {shortSha(sha)}</span>}
        <ChevronDownIcon className="size-3 shrink-0 text-ink-3" />
      </button>
      {open && (
        <div
          id={`${id}-panel`}
          role="dialog"
          aria-label="Switch branch or tag"
          className="absolute top-full right-2 left-2 z-30 mt-1.5 overflow-hidden sm:right-0 sm:left-auto sm:w-80 rounded-xl border border-line bg-surface shadow-[0_12px_40px_rgba(0,0,0,0.16)]"
        >
          <div className="border-b border-line p-2">
            <input
              autoFocus
              value={typed}
              onChange={(e) => {
                setTyped(e.target.value);
                setActive(0);
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") setOpen(false);
                else if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setActive((a) => Math.min(a + 1, list.length - 1));
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setActive((a) => Math.max(a - 1, 0));
                } else if (e.key === "Enter") {
                  e.preventDefault();
                  const pick = list[active]?.name ?? typed.trim();
                  if (pick) choose(pick);
                }
              }}
              placeholder="Find a branch or tag"
              aria-label="Find a branch or tag"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              className="h-9 w-full rounded-lg border border-line bg-bg px-3 font-mono text-[16px] placeholder:font-sans placeholder:text-ink-3 focus:border-line-strong focus:outline-none sm:text-[13px]"
            />
          </div>
          <ul role="listbox" aria-label="Branches and tags" className="max-h-72 overflow-y-auto py-1">
            {refs === undefined && <li className="px-3 py-2 text-[13px] text-ink-3">Loading…</li>}
            {refs === null && <li className="px-3 py-2 text-[13px] text-ink-3">Couldn&apos;t load branches.</li>}
            {refs && list.length === 0 && (
              <li className="px-3 py-2 text-[13px] text-ink-3">No branch or tag matches. Enter reads it anyway.</li>
            )}
            {list.map((r, i) => (
              <li key={`${r.tag}:${r.name}`} role="option" aria-selected={i === active}>
                <button
                  type="button"
                  onClick={() => choose(r.name)}
                  onPointerEnter={() => setActive(i)}
                  className={cn(
                    "flex w-full items-center gap-2 px-3 py-2 text-left font-mono text-[13px]",
                    i === active && "bg-sunken",
                  )}
                >
                  <span className="grid size-4 shrink-0 place-items-center text-accent">
                    {r.name === refName && <CheckIcon className="size-4" active />}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{r.name}</span>
                  {(r.tag || r.name === refs?.defaultBranch) && (
                    <span className="shrink-0 font-sans text-[11px] text-ink-3">{r.tag ? "tag" : "default"}</span>
                  )}
                </button>
              </li>
            ))}
          </ul>
          <Link
            href={compareUrl(owner, repo, isSha ? sha : refName, null)}
            onClick={() => setOpen(false)}
            className="flex items-center gap-2 border-t border-line px-3 py-2.5 text-[13px] font-medium text-ink-2 hover:bg-sunken hover:text-ink"
          >
            <ChangeIcon className="size-4 shrink-0" />
            Compare {label} with another branch or fork
          </Link>
        </div>
      )}
    </div>
  );
}
