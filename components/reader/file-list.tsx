import { FileIcon, FileTextIcon, ArchiveIcon, Link1Icon } from "@radix-ui/react-icons";
import Link from "next/link";
import type { TreeEntry } from "@/lib/github";
import { readerBlobUrl, readerTreeUrl } from "@/lib/source";
import { cn } from "@/lib/utils";
import { HeatDot } from "./repo-tree";

export function FolderGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 15 15" width="15" height="15" aria-hidden className={className}>
      <path
        d="M1.5 3.5h4l1.5 1.5h6.5v7.5h-12z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Icon for a tree entry. */
export function EntryIcon({ entry, className }: { entry: TreeEntry; className?: string }) {
  if (entry.type === "dir") return <FolderGlyph className={cn("shrink-0 text-ink-2", className)} />;
  const Icon =
    entry.type === "submodule"
      ? ArchiveIcon
      : entry.type === "symlink"
        ? Link1Icon
        : /\.(md|mdx|txt|rst)$/i.test(entry.name)
          ? FileTextIcon
          : FileIcon;
  return <Icon className={cn("shrink-0 text-ink-3", className)} />;
}

/** A directory listing. `currentPath` highlights the open file. */
export function FileList({
  entries,
  owner,
  repo,
  refName,
  dir,
  currentPath,
  dense = false,
}: {
  entries: TreeEntry[];
  owner: string;
  repo: string;
  refName: string;
  dir: string;
  currentPath?: string;
  dense?: boolean;
}) {
  const parent = dir.includes("/") ? dir.slice(0, dir.lastIndexOf("/")) : "";
  return (
    <ul className={cn("text-[14px]", !dense && "divide-y divide-line")}>
      {dir && (
        <li>
          <Link
            href={readerTreeUrl(owner, repo, refName, parent)}
            className={cn(
              "flex items-center gap-2.5 text-ink-2 hover:bg-sunken",
              dense ? "rounded-md px-2 py-1.5" : "px-4 py-2.5",
            )}
          >
            <span className="w-[15px] text-center font-mono text-[13px]">..</span>
            <span className="sr-only">Parent directory</span>
          </Link>
        </li>
      )}
      {entries.map((e) => {
        const isDir = e.type === "dir";
        const href = isDir ? readerTreeUrl(owner, repo, refName, e.path) : readerBlobUrl(owner, repo, refName, e.path);
        const active = currentPath === e.path;
        const inner = (
          <>
            <EntryIcon entry={e} />
            <span className={cn("min-w-0 flex-1 truncate", isDir && "font-medium")}>{e.name}</span>
            <HeatDot path={e.path} />
          </>
        );
        const cls = cn(
          "flex items-center gap-2.5",
          dense ? "rounded-md px-2 py-1.5" : "px-4 py-2.5",
          active ? "bg-sunken font-medium text-ink" : "text-ink hover:bg-sunken",
        );
        return (
          <li key={e.path}>
            {e.type === "submodule" ? (
              <span className={cn(cls, "text-ink-3 hover:bg-transparent")} title="Submodule (not browsable)">
                {inner}
              </span>
            ) : (
              <Link href={href} className={cls} aria-current={active ? "page" : undefined}>
                {inner}
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}
