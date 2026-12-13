/**
 * A file's history and blame (F44), shaped for the reader. Pure and
 * runtime-agnostic, so the mapping from GitHub's answers is tested.
 */

export type FileCommit = {
  sha: string;
  /** The first line of the message. */
  headline: string;
  /** ISO time of the commit. */
  date: string;
  author: { login: string | null; name: string | null; avatarUrl: string | null };
};

/** Lines `start`–`end` were last changed by `commit`. */
export type BlameRange = { start: number; end: number; commit: FileCommit };

export type RestCommit = {
  sha: string;
  commit: {
    message: string;
    author: { name?: string | null; date?: string | null } | null;
    committer?: { date?: string | null } | null;
  };
  author: { login: string; avatar_url: string } | null;
};

export type GraphBlame = {
  data?: {
    repository: {
      isPrivate: boolean;
      object: {
        blame?: {
          ranges: {
            startingLine: number;
            endingLine: number;
            commit: {
              oid: string;
              messageHeadline: string;
              committedDate: string;
              author: { name: string | null; user: { login: string; avatarUrl: string } | null } | null;
            };
          }[];
        };
      } | null;
    } | null;
  };
};

export function fromRestCommit(c: RestCommit): FileCommit {
  return {
    sha: c.sha,
    headline: (c.commit.message.split("\n")[0] ?? "").trim(),
    date: c.commit.committer?.date ?? c.commit.author?.date ?? "",
    author: {
      login: c.author?.login ?? null,
      name: c.commit.author?.name ?? null,
      avatarUrl: c.author?.avatar_url ?? null,
    },
  };
}

type GraphRange = NonNullable<NonNullable<NonNullable<GraphBlame["data"]>["repository"]>["object"]>["blame"];

export function fromGraphBlame(ranges: NonNullable<GraphRange>["ranges"]): BlameRange[] {
  return ranges.map((r) => ({
    start: r.startingLine,
    end: r.endingLine,
    commit: {
      sha: r.commit.oid,
      headline: r.commit.messageHeadline,
      date: r.commit.committedDate,
      author: {
        login: r.commit.author?.user?.login ?? null,
        name: r.commit.author?.name ?? null,
        avatarUrl: r.commit.author?.user?.avatarUrl ?? null,
      },
    },
  }));
}

/** A commit behind some of the selected lines, with those lines. */
export type LinesCommit = { commit: FileCommit; lines: { start: number; end: number }[] };

/**
 * The commits that last changed lines `start`–`end`, newest first, each with
 * the parts of the selection it wrote.
 */
export function blameForLines(ranges: BlameRange[], start: number, end: number): LinesCommit[] {
  const by = new Map<string, LinesCommit>();
  for (const r of ranges) {
    const s = Math.max(start, r.start);
    const e = Math.min(end, r.end);
    if (s > e) continue;
    const entry = by.get(r.commit.sha) ?? { commit: r.commit, lines: [] };
    const last = entry.lines[entry.lines.length - 1];
    if (last && last.end + 1 === s) last.end = e;
    else entry.lines.push({ start: s, end: e });
    by.set(r.commit.sha, entry);
  }
  return [...by.values()].sort((a, b) => (a.commit.date < b.commit.date ? 1 : a.commit.date > b.commit.date ? -1 : 0));
}
