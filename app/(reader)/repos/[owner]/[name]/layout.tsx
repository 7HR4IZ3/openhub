import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { GitHubErrorNote } from "@/components/discovery/github-error";
import { RepoHeader } from "@/components/reader/repo-header";
import { RepoTree, RepoTreeDrawer, RepoTreeProvider } from "@/components/reader/repo-tree";
import { getContents, getRepo, GitHubError, resolveCommit, type RepoSummary, type TreeEntry } from "@/lib/github";
import { isValidRepoPart } from "@/lib/source";

/**
 * Everything that stays put while reading a repository: the header and the
 * file tree. Moving between folders and files only re-renders the page below.
 */
export default async function RepoLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ owner: string; name: string }>;
}) {
  const { owner, name } = await params;
  if (!isValidRepoPart(owner) || !isValidRepoPart(name)) notFound();

  let repo: RepoSummary;
  try {
    repo = await getRepo(owner, name);
  } catch (e) {
    if (e instanceof GitHubError && e.kind === "not_found") notFound();
    return <GitHubErrorNote error={e} />;
  }

  // Render the top of the tree on the server so it appears with the page.
  const root: TreeEntry[] | null = await resolveCommit(repo.owner, repo.name, repo.defaultBranch)
    .then((sha) => getContents(repo.owner, repo.name, sha, ""))
    .then((res) => (res.kind === "dir" ? res.entries : null))
    .catch(() => null);

  return (
    <RepoTreeProvider owner={repo.owner} repo={repo.name} defaultBranch={repo.defaultBranch} initial={root}>
      <RepoHeader repo={repo} />
      <div className="lg:grid lg:grid-cols-[280px_minmax(0,1fr)]">
        <aside className="hidden border-r border-line lg:block">
          <div className="sticky top-0 max-h-dvh overflow-y-auto [scrollbar-width:thin]">
            <RepoTree />
          </div>
        </aside>
        <div className="min-w-0">{children}</div>
      </div>
      <RepoTreeDrawer />
    </RepoTreeProvider>
  );
}
