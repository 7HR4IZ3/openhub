import type { Metadata } from "next";
import { ArrowLeftIcon } from "@radix-ui/react-icons";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BackButton } from "@/components/shell/page-header";
import { CodeViewer } from "@/components/reader/code-viewer";
import { FileList } from "@/components/reader/file-list";
import { MarkdownDoc } from "@/components/reader/markdown-doc";
import { RepoHeader } from "@/components/reader/repo-header";
import { RepoDiscussion } from "@/components/reader/repo-discussion";
import { GitHubErrorNote } from "@/components/discovery/github-error";
import {
  getContents,
  getReadme,
  getRepo,
  GitHubError,
  resolveCommit,
  type FileContent,
  type RepoSummary,
  type TreeEntry,
} from "@/lib/github";
import { highlightFile } from "@/lib/highlight";
import { githubBlobUrl, isSafeRepoPath, languageFromPath, readerTreeUrl, splitLines } from "@/lib/source";
import { formatBytes } from "@/lib/utils";

type Params = { owner: string; name: string; path?: string[] };

type Location = { mode: "tree" | "blob"; ref: string | null; path: string };

function parseLocation(segments: string[] | undefined): Location | null {
  if (!segments || segments.length === 0) return { mode: "tree", ref: null, path: "" };
  const [mode, ref, ...rest] = segments.map((s) => decodeURIComponent(s));
  if ((mode !== "tree" && mode !== "blob") || !ref) return null;
  const path = rest.join("/");
  if (path && !isSafeRepoPath(path)) return null;
  if (mode === "blob" && !path) return null;
  return { mode, ref, path };
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { owner, name, path } = await params;
  const loc = parseLocation(path);
  const file = loc?.path ? ` · ${loc.path}` : "";
  return { title: `${owner}/${name}${file}` };
}

export default async function RepoPage({ params }: { params: Promise<Params> }) {
  const { owner, name, path: segments } = await params;
  const loc = parseLocation(segments);
  if (!loc) notFound();

  let repo: RepoSummary;
  let sha: string;
  try {
    repo = await getRepo(owner, name);
    sha = await resolveCommit(owner, name, loc.ref ?? repo.defaultBranch);
  } catch (e) {
    if (e instanceof GitHubError && e.kind === "not_found") notFound();
    return <GitHubErrorNote error={e} />;
  }
  const refName = loc.ref ?? repo.defaultBranch;
  const o = repo.owner;
  const r = repo.name;

  return (
    <div>
      <RepoHeader repo={repo} refName={refName} sha={sha} />
      <Breadcrumbs owner={o} repo={r} refName={refName} path={loc.path} />
      {loc.mode === "tree" ? (
        <TreeView repo={repo} sha={sha} refName={refName} dir={loc.path} />
      ) : (
        <BlobView repo={repo} sha={sha} refName={refName} path={loc.path} />
      )}
    </div>
  );
}

function Breadcrumbs({ owner, repo, refName, path }: { owner: string; repo: string; refName: string; path: string }) {
  const parts = path ? path.split("/") : [];
  const parent = parts.length > 1 ? parts.slice(0, -1).join("/") : "";
  // Up one folder, or back out of the reader from the repository root.
  const up = parts.length > 0 ? readerTreeUrl(owner, repo, refName, parent) : null;
  return (
    <nav
      aria-label="Path"
      className="sticky top-0 z-20 flex h-11 items-center gap-1 border-b border-line bg-bg/90 pr-4 pl-2 backdrop-blur-xl md:px-6"
    >
      {up ? (
        <Link
          href={up}
          aria-label="Up one folder"
          className="flex size-9 shrink-0 items-center justify-center rounded-full text-ink-2 hover:bg-sunken md:hidden"
        >
          <ArrowLeftIcon className="size-[18px]" />
        </Link>
      ) : (
        <span className="md:hidden">
          <BackButton fallback="/explore" />
        </span>
      )}
      <ol className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto font-mono text-[13px] whitespace-nowrap [scrollbar-width:none]">
        <li>
          <Link href={readerTreeUrl(owner, repo, refName)} className={parts.length ? "hover:underline" : "font-medium"}>
            {repo}
          </Link>
        </li>
        {parts.map((part, i) => {
          const sub = parts.slice(0, i + 1).join("/");
          const last = i === parts.length - 1;
          return (
            <li key={sub} className="flex items-center gap-1">
              <span className="text-ink-3">/</span>
              {last ? (
                <span className="font-medium" aria-current="page">
                  {part}
                </span>
              ) : (
                <Link href={readerTreeUrl(owner, repo, refName, sub)} className="text-ink-2 hover:text-ink hover:underline">
                  {part}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

async function TreeView({ repo, sha, refName, dir }: { repo: RepoSummary; sha: string; refName: string; dir: string }) {
  let entries: TreeEntry[];
  try {
    const res = await getContents(repo.owner, repo.name, sha, dir);
    if (res.kind !== "dir") notFound();
    entries = res.entries;
  } catch (e) {
    if (e instanceof GitHubError && e.kind === "not_found") notFound();
    return <GitHubErrorNote error={e} />;
  }
  const readme = await getReadme(repo.owner, repo.name, sha, dir).catch(() => null);
  const readmeDir = readme?.path.includes("/") ? readme.path.slice(0, readme.path.lastIndexOf("/")) : "";

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="min-w-0 lg:border-r lg:border-line">
        <section aria-label="Files" className="border-b border-line">
          <FileList entries={entries} owner={repo.owner} repo={repo.name} refName={refName} dir={dir} />
        </section>
        {readme && (
          <section aria-label="README" className="px-4 py-6 md:px-8 md:py-8">
            <p className="mb-4 font-mono text-[12px] text-ink-3">{readme.path}</p>
            <MarkdownDoc text={readme.text} owner={repo.owner} repo={repo.name} sha={sha} dir={readmeDir} />
          </section>
        )}
      </div>
      <aside aria-label="Discussion" className="border-t border-line lg:border-t-0">
        <RepoDiscussion owner={repo.owner} repo={repo.name} />
      </aside>
    </div>
  );
}

async function BlobView({ repo, sha, refName, path }: { repo: RepoSummary; sha: string; refName: string; path: string }) {
  const dir = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
  let file: FileContent;
  let siblings: TreeEntry[] = [];
  try {
    const [res, parent] = await Promise.all([
      getContents(repo.owner, repo.name, sha, path),
      getContents(repo.owner, repo.name, sha, dir).catch(() => null),
    ]);
    if (res.kind !== "file") notFound();
    file = res.file;
    if (parent?.kind === "dir") siblings = parent.entries;
  } catch (e) {
    if (e instanceof GitHubError && e.kind === "not_found") notFound();
    return <GitHubErrorNote error={e} />;
  }

  const fileList = (
    <FileList entries={siblings} owner={repo.owner} repo={repo.name} refName={refName} dir={dir} currentPath={path} dense />
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[260px_minmax(0,1fr)]">
      <aside aria-label="Files in this folder" className="hidden border-r border-line lg:block">
        <div className="sticky top-11 max-h-[calc(100dvh-2.75rem)] overflow-y-auto p-2">{fileList}</div>
      </aside>
      <div className="min-w-0">
        {siblings.length > 0 && (
          <details className="border-b border-line lg:hidden">
            <summary className="cursor-pointer px-4 py-2.5 text-[13px] text-ink-2">Files in this folder</summary>
            <div className="px-2 pb-2">{fileList}</div>
          </details>
        )}
        {file.text === null ? (
          <div className="px-6 py-16 text-center">
            <p className="font-serif text-xl">
              {file.reason === "too_large" ? "This file is too large to show here" : "This file isn't text"}
            </p>
            <p className="mt-2 text-sm text-ink-2">{formatBytes(file.size)}</p>
            <a
              href={githubBlobUrl(repo.owner, repo.name, sha, path)}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 inline-block text-sm font-medium text-accent hover:underline"
            >
              View it on GitHub
            </a>
          </div>
        ) : (
          <CodeViewer
            html={await highlightFile(file.text, languageFromPath(path))}
            lineCount={splitLines(file.text).length}
            owner={repo.owner}
            repo={repo.name}
            sha={sha}
            refName={refName}
            path={path}
            size={file.size}
            language={languageFromPath(path) === "text" ? null : languageFromPath(path)}
          />
        )}
      </div>
    </div>
  );
}
