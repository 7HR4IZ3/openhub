import type { Metadata } from "next";
import { ArrowLeftIcon } from "@radix-ui/react-icons";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BackButton } from "@/components/shell/page-header";
import { CodeViewer } from "@/components/reader/code-viewer";
import { FileList } from "@/components/reader/file-list";
import { MarkdownDoc } from "@/components/reader/markdown-doc";
import { RepoDiscussion } from "@/components/reader/repo-discussion";
import { RepoTours } from "@/components/tours/tour-list";
import { FilesButton } from "@/components/reader/repo-tree";
import { GitHubErrorNote } from "@/components/discovery/github-error";
import {
  getChange,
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
import { outlineSymbols } from "@/lib/outline";
import {
  compareHeadTarget,
  githubBlobUrl,
  isSafeRepoPath,
  languageFromPath,
  parseCompareHead,
  parseCompareSpec,
  readerTreeUrl,
  shortSha,
  splitLines,
} from "@/lib/source";
import { RefPicker } from "@/components/reader/ref-picker";
import { CompareFiles, CompareForm, CompareSummary } from "@/components/reader/compare-view";
import { formatBytes } from "@/lib/utils";

type Params = { owner: string; name: string; path?: string[] };

type Location =
  { mode: "tree" | "blob"; ref: string | null; path: string } | { mode: "compare"; base: string; head: string | null };

function parseLocation(segments: string[] | undefined): Location | null {
  if (!segments || segments.length === 0) return { mode: "tree", ref: null, path: "" };
  if (segments[0] === "compare") {
    // A branch with a slash may arrive as one segment or several.
    const spec = parseCompareSpec(
      segments
        .slice(1)
        .map((s) => decodeURIComponent(s))
        .join("/"),
    );
    return spec ? { mode: "compare", ...spec } : null;
  }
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
  const file =
    loc?.mode === "compare" ? ` · ${loc.base}${loc.head ? `…${loc.head}` : ""}` : loc?.path ? ` · ${loc.path}` : "";
  return {
    title: `${owner}/${name}${file}`,
    alternates: {
      types: { "application/rss+xml": [{ url: `/rss/r/${owner}/${name}`, title: `${owner}/${name} on OpenHub` }] },
    },
  };
}

export default async function RepoPage({ params }: { params: Promise<Params> }) {
  const { owner, name, path: segments } = await params;
  const loc = parseLocation(segments);
  if (!loc) notFound();
  if (loc.mode === "compare") return <CompareView owner={owner} name={name} base={loc.base} head={loc.head} />;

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
      <Breadcrumbs owner={o} repo={r} refName={refName} sha={sha} path={loc.path} mode={loc.mode} />
      {loc.mode === "tree" ? (
        <TreeView repo={repo} sha={sha} refName={refName} dir={loc.path} />
      ) : (
        <BlobView repo={repo} sha={sha} refName={refName} path={loc.path} />
      )}
    </div>
  );
}

function Breadcrumbs({
  owner,
  repo,
  refName,
  sha,
  path,
  mode,
}: {
  owner: string;
  repo: string;
  refName: string;
  sha: string;
  path: string;
  mode: "tree" | "blob";
}) {
  const parts = path ? path.split("/") : [];
  const parent = parts.length > 1 ? parts.slice(0, -1).join("/") : "";
  // Up one folder, or back out of the reader from the repository root.
  const up = parts.length > 0 ? readerTreeUrl(owner, repo, refName, parent) : null;
  return (
    <nav
      aria-label="Path"
      className="sticky top-[env(safe-area-inset-top)] z-20 flex h-11 items-center gap-2 border-b border-line bg-bg/90 pr-2 pl-2 backdrop-blur-xl md:pr-4 md:pl-6"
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
                <Link
                  href={readerTreeUrl(owner, repo, refName, sub)}
                  className="text-ink-2 hover:text-ink hover:underline"
                >
                  {part}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
      <RefPicker owner={owner} repo={repo} refName={refName} sha={sha} mode={mode} path={path} />
      <FilesButton className="ml-1 lg:hidden" />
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
    <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 xl:border-r xl:border-line">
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
      <aside aria-label="Discussion" className="border-t border-line xl:border-t-0">
        {dir === "" && <RepoTours owner={repo.owner} repo={repo.name} />}
        <RepoDiscussion owner={repo.owner} repo={repo.name} />
      </aside>
    </div>
  );
}

async function BlobView({
  repo,
  sha,
  refName,
  path,
}: {
  repo: RepoSummary;
  sha: string;
  refName: string;
  path: string;
}) {
  let file: FileContent;
  try {
    const res = await getContents(repo.owner, repo.name, sha, path);
    if (res.kind !== "file") notFound();
    file = res.file;
  } catch (e) {
    if (e instanceof GitHubError && e.kind === "not_found")
      return <NotOnRef repo={repo} refName={refName} path={path} />;
    return <GitHubErrorNote error={e} />;
  }

  if (file.text === null) {
    return (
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
    );
  }

  const language = languageFromPath(path);
  return (
    <CodeViewer
      html={await highlightFile(file.text, language)}
      lineCount={splitLines(file.text).length}
      symbols={outlineSymbols(file.text, language)}
      owner={repo.owner}
      repo={repo.name}
      sha={sha}
      refName={refName}
      path={path}
      size={file.size}
      language={language === "text" ? null : language}
    />
  );
}

/** A file that isn't on the branch or tag just chosen. */
function NotOnRef({ repo, refName, path }: { repo: RepoSummary; refName: string; path: string }) {
  return (
    <div className="px-6 py-16 text-center">
      <p className="font-serif text-xl">
        <span className="font-mono text-[17px]">{path.split("/").pop()}</span> isn&apos;t on {refName}
      </p>
      <p className="mt-2 text-sm text-ink-2">It may have moved, or it was added on another branch.</p>
      <Link
        href={readerTreeUrl(repo.owner, repo.name, refName)}
        className="mt-4 inline-block text-sm font-medium text-accent hover:underline"
      >
        Browse {refName}
      </Link>
    </div>
  );
}

/** `/repos/o/r/compare/base...head`: choose two ends, then read and post from the files that changed. */
async function CompareView({
  owner,
  name,
  base,
  head,
}: {
  owner: string;
  name: string;
  base: string;
  head: string | null;
}) {
  let repo: RepoSummary;
  try {
    repo = await getRepo(owner, name);
  } catch (e) {
    if (e instanceof GitHubError && e.kind === "not_found") notFound();
    return <GitHubErrorNote error={e} />;
  }
  const bar = (
    <nav
      aria-label="Compare"
      className="sticky top-[env(safe-area-inset-top)] z-20 flex h-11 items-center gap-2 border-b border-line bg-bg/90 pr-2 pl-2 backdrop-blur-xl md:pr-4 md:pl-6"
    >
      <span className="md:hidden">
        <BackButton fallback={readerTreeUrl(repo.owner, repo.name)} />
      </span>
      <p className="min-w-0 flex-1 truncate font-mono text-[13px]">
        <Link href={readerTreeUrl(repo.owner, repo.name, base)} className="hover:underline">
          {repo.name}
        </Link>
        <span className="text-ink-3"> / </span>
        <span className="font-medium">compare</span>
      </p>
    </nav>
  );
  const form = <CompareForm owner={repo.owner} repo={repo.name} base={base} head={head} />;
  if (!head) {
    return (
      <div>
        {bar}
        {form}
        <p className="px-6 py-12 text-center text-sm text-ink-2">
          Choose a branch, tag or commit to compare with {base}. For a fork, type its owner and a colon:{" "}
          <span className="font-mono">someone:branch</span>.
        </p>
      </div>
    );
  }
  const split = parseCompareHead(head, { owner: repo.owner, repo: repo.name });
  if (!split || !compareHeadTarget(head, { owner: repo.owner, repo: repo.name })) notFound();
  let loaded: Awaited<ReturnType<typeof getChange>>;
  try {
    loaded = await getChange(repo.owner, repo.name, base, split.head, split.fork);
  } catch (e) {
    return (
      <div>
        {bar}
        {form}
        <GitHubErrorNote error={e} />
      </div>
    );
  }
  return (
    <div>
      {bar}
      {form}
      <CompareSummary
        files={loaded.files.map((f) => ({
          path: f.filename,
          additions: f.additions,
          deletions: f.deletions,
          patch: null,
        }))}
        base={`${base} @ ${shortSha(loaded.baseSha!)}`}
        head={`${head} @ ${shortSha(loaded.headSha)}`}
        className="px-3 pt-4 md:px-6"
      />
      <CompareFiles
        owner={loaded.repo.owner}
        repo={loaded.repo.name}
        baseSha={loaded.baseSha!}
        headSha={loaded.headSha}
        fork={loaded.fork}
        license={loaded.repo.license}
        files={loaded.files.map((f) => ({
          path: f.filename,
          additions: f.additions,
          deletions: f.deletions,
          patch: f.patch,
        }))}
      />
    </div>
  );
}
