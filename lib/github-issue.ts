/**
 * "Open an issue on GitHub" from a post (F55, 8.4): a link to GitHub's
 * new-issue form, prefilled. OpenHub sends nothing to GitHub; the person
 * reviews and files it there. Pure, for the browser and tests.
 */
import { formatLineHash, githubBlobUrl, type LineRange } from "./source";

/** GitHub's form takes long URLs, but browsers and proxies cut them somewhere past 8,000 characters. */
export const MAX_ISSUE_URL = 7500;
const MAX_TITLE = 80;

type LinesSource = {
  owner: string;
  repo: string;
  commitSha: string;
  path: string;
  startLine: number;
  endLine: number;
  ranges?: LineRange[];
  proposed?: string;
};
type DiffSource = { owner: string; repo: string; baseSha: string | null; headSha: string; path: string };

export type IssuePost = {
  /** The post's own address on this site. */
  url: string;
  body: string;
  sources: LinesSource[];
  diff: DiffSource | null;
};

/** The repository an issue would go to: the first quoted code's, or the diff's. Null without either. */
export function issueRepo(post: Pick<IssuePost, "sources" | "diff">): { owner: string; repo: string } | null {
  const first = post.sources[0] ?? post.diff;
  return first ? { owner: first.owner, repo: first.repo } : null;
}

/** The post's first line of text, without Markdown marks, shortened; else the file it quotes. */
export function issueTitle(body: string, fallbackPath: string): string {
  const line =
    body
      .split("\n")
      .map((l) =>
        l
          .replace(/^#+\s*|^>\s*|^[-*]\s+/, "")
          .replace(/[*_`~]/g, "")
          .trim(),
      )
      .find((l) => l.length > 0) ?? "";
  const title = line || `About ${fallbackPath}`;
  return title.length > MAX_TITLE ? `${title.slice(0, MAX_TITLE - 1).trimEnd()}…` : title;
}

/**
 * The issue's text: where the discussion is, then a permalink at the commit
 * for each quoted range in that repository (GitHub shows them as code), the
 * change for a diff post, and a suggested replacement as a code block.
 */
export function issueBody(post: IssuePost): string {
  const repo = issueRepo(post);
  const parts = [`From a discussion on OpenHub: ${post.url}`];
  for (const s of post.sources) {
    if (
      !repo ||
      s.owner.toLowerCase() !== repo.owner.toLowerCase() ||
      s.repo.toLowerCase() !== repo.repo.toLowerCase()
    ) {
      continue;
    }
    const ranges = s.ranges?.length ? s.ranges : [{ start: s.startLine, end: s.endLine }];
    parts.push(ranges.map((r) => githubBlobUrl(s.owner, s.repo, s.commitSha, s.path, r)).join("\n"));
    if (s.proposed !== undefined) {
      const fence = s.proposed.includes("```") ? "````" : "```";
      parts.push(`Suggested replacement for ${s.path}#${formatLineHash({ start: s.startLine, end: s.endLine })}:`);
      parts.push(`${fence}\n${s.proposed}\n${fence}`);
    }
  }
  if (post.diff && post.sources.length === 0) {
    const d = post.diff;
    const at = d.baseSha ? `compare/${d.baseSha}...${d.headSha}` : `commit/${d.headSha}`;
    parts.push(`The change to ${d.path}: https://github.com/${d.owner}/${d.repo}/${at}`);
  }
  return parts.join("\n\n");
}

/**
 * GitHub's new-issue form for the post's repository, or null when the post
 * quotes no repository. A body too long for a URL loses its suggestion
 * blocks, then keeps only the links.
 */
export function newIssueUrl(post: IssuePost): string | null {
  const repo = issueRepo(post);
  if (!repo) return null;
  const firstPath = post.sources[0]?.path ?? post.diff?.path ?? "";
  const base = `https://github.com/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.repo)}/issues/new`;
  const build = (body: string) => {
    const params = new URLSearchParams({ title: issueTitle(post.body, firstPath), body });
    return `${base}?${params.toString()}`;
  };
  let url = build(issueBody(post));
  if (url.length > MAX_ISSUE_URL) {
    url = build(issueBody({ ...post, sources: post.sources.map((s) => ({ ...s, proposed: undefined })) }));
  }
  if (url.length > MAX_ISSUE_URL) url = build(`From a discussion on OpenHub: ${post.url}`);
  return url;
}
