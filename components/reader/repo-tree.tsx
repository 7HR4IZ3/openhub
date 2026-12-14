"use client";

import { ChevronRightIcon, Cross2Icon, ReloadIcon } from "@radix-ui/react-icons";
import { useQuery } from "convex/react";
import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { TreeEntry } from "@/lib/github";
import { api } from "@/convex/_generated/api";
import { heatByPath, heatLevel, parentDirs, parseReaderPath, readerBlobUrl, readerTreeUrl } from "@/lib/source";
import { cn } from "@/lib/utils";
import { EntryIcon, FolderGlyph } from "./file-list";

type DirState = { status: "loading" } | { status: "ok"; entries: TreeEntry[] } | { status: "error"; message: string };

type TreeContext = {
  owner: string;
  repo: string;
  refName: string;
  /** What the reader is showing now. */
  current: { mode: "root" | "tree" | "blob"; path: string };
  dir: (path: string) => DirState | undefined;
  isOpen: (path: string) => boolean;
  toggle: (path: string) => void;
  open: (path: string) => void;
  retry: (path: string) => void;
  drawerOpen: boolean;
  setDrawerOpen: (open: boolean) => void;
  /** Posts about each discussed file and folder (F39). */
  heat: Map<string, number>;
};

const Ctx = createContext<TreeContext | null>(null);

function useTree(): TreeContext {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useTree must be used inside RepoTreeProvider");
  return ctx;
}

const key = (ref: string, path: string) => `${ref}\u0000${path}`;

/**
 * Holds the repository's file tree for the whole reader. It lives in the
 * repository layout, so it survives navigation: folders load once, stay
 * expanded, and only the content pane changes.
 */
export function RepoTreeProvider({
  owner,
  repo,
  defaultBranch,
  initial,
  children,
}: {
  owner: string;
  repo: string;
  defaultBranch: string;
  /** The root listing at the default branch, rendered on the server. */
  initial: TreeEntry[] | null;
  children: ReactNode;
}) {
  const pathname = usePathname() ?? "";
  const loc = parseReaderPath(pathname);
  const here =
    loc && loc.owner.toLowerCase() === owner.toLowerCase() && loc.repo.toLowerCase() === repo.toLowerCase()
      ? loc
      : null;
  const refName = here?.ref ?? defaultBranch;
  const mode = here?.mode ?? "root";
  const path = here?.path ?? "";

  const [dirs, setDirs] = useState<Record<string, DirState>>(() =>
    initial ? { [key(defaultBranch, "")]: { status: "ok", entries: initial } } : {},
  );
  // Folders the reader explicitly opened or closed. Everything else is open
  // exactly when it contains what is being shown.
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});
  const [drawerOpen, setDrawerOpen] = useState(false);
  const requested = useRef(new Set<string>(initial ? [key(defaultBranch, "")] : []));
  const heatRows = useQuery(api.repos.fileHeat, { owner, repo });
  const heat = useMemo(() => heatByPath(heatRows ?? []), [heatRows]);

  const load = useCallback(
    (ref: string, dir: string, force = false) => {
      const k = key(ref, dir);
      if (requested.current.has(k) && !force) return;
      requested.current.add(k);
      setDirs((d) => ({ ...d, [k]: { status: "loading" } }));
      fetch(`/api/repos/${owner}/${repo}/contents?${new URLSearchParams({ ref, path: dir })}`)
        .then(async (res) => {
          const body = (await res.json().catch(() => null)) as { entries?: TreeEntry[]; error?: string } | null;
          if (!res.ok || !body?.entries) throw new Error(body?.error ?? "Couldn't load this folder.");
          return body.entries;
        })
        .then((entries) => setDirs((d) => ({ ...d, [k]: { status: "ok", entries } })))
        .catch((e: unknown) => {
          requested.current.delete(k);
          const message = e instanceof Error ? e.message : "Couldn't load this folder.";
          setDirs((d) => ({ ...d, [k]: { status: "error", message } }));
        });
    },
    [owner, repo],
  );

  // Folders that lead to what is being shown.
  const trail = useMemo(() => {
    if (mode === "blob") return parentDirs(path);
    if (mode === "tree" && path) return [...parentDirs(path), path];
    return [""];
  }, [mode, path]);

  useEffect(() => {
    for (const d of trail) load(refName, d);
  }, [trail, refName, load]);

  const value = useMemo<TreeContext>(() => {
    const onTrail = new Set(trail);
    const isOpen = (p: string) => p === "" || (overrides[key(refName, p)] ?? onTrail.has(p));
    return {
      owner,
      repo,
      refName,
      current: { mode, path },
      dir: (p) => dirs[key(refName, p)],
      isOpen,
      toggle: (p) => {
        const next = !isOpen(p);
        setOverrides((o) => ({ ...o, [key(refName, p)]: next }));
        if (next) load(refName, p);
      },
      open: (p) => {
        setOverrides((o) => ({ ...o, [key(refName, p)]: true }));
        load(refName, p);
      },
      retry: (p) => load(refName, p, true),
      drawerOpen,
      setDrawerOpen,
      heat,
    };
  }, [owner, repo, refName, mode, path, trail, dirs, overrides, drawerOpen, load, heat]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** The file tree. Rendered in the desktop sidebar and the phone drawer. */
export function RepoTree({ className, inDrawer = false }: { className?: string; inDrawer?: boolean }) {
  const { refName } = useTree();
  return (
    <nav aria-label="Repository files" className={cn("pb-6", className)}>
      <div
        className={cn(
          "sticky top-[env(safe-area-inset-top)] z-10 flex h-11 items-center justify-between gap-2 border-b border-line bg-bg/92 px-4 backdrop-blur-xl",
          inDrawer && "pr-12",
        )}
      >
        <span className="text-[13px] font-semibold">Files</span>
        <span
          className="truncate rounded-full bg-sunken px-2 py-0.5 font-mono text-[11.5px] text-ink-2"
          title={refName}
        >
          {refName}
        </span>
      </div>
      <div className="px-2 pt-2">
        <TreeLevel dir="" depth={0} />
      </div>
    </nav>
  );
}

function TreeLevel({ dir, depth }: { dir: string; depth: number }) {
  const tree = useTree();
  const state = tree.dir(dir);
  const pad = { paddingLeft: 10 + depth * 14 };

  if (!state || state.status === "loading") {
    return (
      <div aria-hidden className="space-y-2 py-1.5" style={pad}>
        {[0.6, 0.45, 0.7].map((w, i) => (
          <div key={i} className="h-3 animate-pulse rounded bg-sunken" style={{ width: `${w * 100}%` }} />
        ))}
      </div>
    );
  }
  if (state.status === "error") {
    return (
      <div className="flex items-center gap-2 py-1.5 pr-2 text-[12.5px] text-ink-3" style={pad}>
        <span className="truncate">{state.message}</span>
        <button
          type="button"
          onClick={() => tree.retry(dir)}
          className="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 font-medium text-ink-2 hover:bg-sunken hover:text-ink"
        >
          <ReloadIcon className="size-3" /> Retry
        </button>
      </div>
    );
  }
  if (state.entries.length === 0) {
    return (
      <p className="py-1.5 text-[12.5px] text-ink-3" style={pad}>
        Empty folder
      </p>
    );
  }
  return (
    <ul role={depth === 0 ? "tree" : "group"} aria-label={depth === 0 ? "Files" : undefined}>
      {state.entries.map((entry) => (
        <TreeItem key={entry.path} entry={entry} depth={depth} />
      ))}
    </ul>
  );
}

function TreeItem({ entry, depth }: { entry: TreeEntry; depth: number }) {
  const tree = useTree();
  const row = useRef<HTMLDivElement>(null);
  const isDir = entry.type === "dir";
  const open = isDir && tree.isOpen(entry.path);
  const active = tree.current.path === entry.path && tree.current.mode === (isDir ? "tree" : "blob");

  useEffect(() => {
    if (active) row.current?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const href = isDir
    ? readerTreeUrl(tree.owner, tree.repo, tree.refName, entry.path)
    : readerBlobUrl(tree.owner, tree.repo, tree.refName, entry.path);

  return (
    <li role="treeitem" aria-expanded={isDir ? open : undefined} aria-selected={active}>
      <div
        ref={row}
        className={cn(
          "flex h-8 items-center rounded-md pr-2 text-[13.5px] transition-colors",
          active ? "bg-sunken font-medium text-ink" : "text-ink-2 hover:bg-sunken/70 hover:text-ink",
        )}
        style={{ paddingLeft: 2 + depth * 14 }}
      >
        {isDir ? (
          <button
            type="button"
            tabIndex={-1}
            aria-label={open ? `Collapse ${entry.name}` : `Expand ${entry.name}`}
            onClick={() => tree.toggle(entry.path)}
            className="flex size-6 shrink-0 items-center justify-center rounded text-ink-3 hover:text-ink"
          >
            <ChevronRightIcon className={cn("transition-transform duration-150", open && "rotate-90")} />
          </button>
        ) : (
          <span className="w-6 shrink-0" aria-hidden />
        )}
        {entry.type === "submodule" ? (
          <span className="flex min-w-0 flex-1 items-center gap-2 text-ink-3" title="Submodule (not browsable)">
            <EntryIcon entry={entry} />
            <span className="truncate">{entry.name}</span>
          </span>
        ) : (
          <Link
            href={href}
            prefetch={false}
            aria-current={active ? "page" : undefined}
            onClick={() => {
              if (isDir) tree.open(entry.path);
              tree.setDrawerOpen(false);
            }}
            className="flex h-full min-w-0 flex-1 items-center gap-2 rounded-sm focus-visible:outline-offset-[-2px]"
          >
            {isDir ? <FolderGlyph className="shrink-0 text-ink-2" /> : <EntryIcon entry={entry} />}
            <span className="min-w-0 flex-1 truncate">{entry.name}</span>
            <HeatDot path={entry.path} />
            <PendingDot />
          </Link>
        )}
      </div>
      {open && <TreeLevel dir={entry.path} depth={depth + 1} />}
    </li>
  );
}

const HEAT_OPACITY = ["", "opacity-45", "opacity-70", "opacity-100"];

/**
 * How discussed a file or folder is: an accent dot, stronger with more
 * posts, and the count on hover. Nothing when no one has posted about it.
 * Used in the tree and in the folder list; outside the reader it shows
 * nothing.
 */
export function HeatDot({ path, className }: { path: string; className?: string }) {
  const tree = useContext(Ctx);
  const posts = tree?.heat.get(path) ?? 0;
  const level = heatLevel(posts);
  if (level === 0) return null;
  const label = `${posts} ${posts === 1 ? "post" : "posts"}`;
  return (
    <span className={cn("flex size-4 shrink-0 items-center justify-center", className)} title={label}>
      <span aria-hidden className={cn("size-1.5 rounded-full bg-accent", HEAT_OPACITY[level])} />
      <span className="sr-only">{label}</span>
    </span>
  );
}

/** A quiet sign that a clicked link is loading. Fixed size, so nothing shifts. */
function PendingDot() {
  const { pending } = useLinkStatus();
  return (
    <span
      aria-hidden
      className={cn(
        "ml-auto size-1.5 shrink-0 rounded-full bg-accent transition-opacity",
        pending ? "animate-pulse opacity-100" : "opacity-0",
      )}
    />
  );
}

/** Opens the file tree on screens without the sidebar. */
export function FilesButton({ className }: { className?: string }) {
  const { setDrawerOpen } = useTree();
  return (
    <button
      type="button"
      onClick={() => setDrawerOpen(true)}
      className={cn(
        "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-line-strong bg-surface px-3 text-[13px] font-medium transition-colors hover:bg-sunken",
        className,
      )}
    >
      <FolderGlyph className="text-ink-2" /> Files
    </button>
  );
}

/** Slide-in file tree for phones and tablets. */
export function RepoTreeDrawer() {
  const { drawerOpen, setDrawerOpen } = useTree();
  const close = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!drawerOpen) return;
    const html = document.documentElement;
    const prev = html.style.overflow;
    html.style.overflow = "hidden";
    close.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDrawerOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      html.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [drawerOpen, setDrawerOpen]);

  return (
    <div className="lg:hidden" inert={!drawerOpen}>
      <div
        aria-hidden
        onClick={() => setDrawerOpen(false)}
        className={cn(
          "fixed inset-0 z-40 bg-black/30 transition-opacity duration-200",
          drawerOpen ? "opacity-100" : "pointer-events-none opacity-0",
        )}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Repository files"
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-[min(86vw,340px)] flex-col border-r border-line bg-bg shadow-[0_0_40px_rgba(0,0,0,0.18)] transition-transform duration-200 ease-out",
          drawerOpen ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="relative min-h-0 flex-1 overflow-y-auto pb-[env(safe-area-inset-bottom)]">
          <RepoTree inDrawer />
        </div>
        <button
          ref={close}
          type="button"
          onClick={() => setDrawerOpen(false)}
          aria-label="Close files"
          className="absolute top-1.5 right-1.5 z-20 flex size-8 items-center justify-center rounded-full bg-bg text-ink-2 hover:bg-sunken hover:text-ink"
        >
          <Cross2Icon />
        </button>
      </div>
    </div>
  );
}
