import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import type { ActionCtx } from "./_generated/server";
import { fetchChangedFile, fetchRepoMeta } from "./github";
import { userToken } from "./githubTokens";
import { internalMutation } from "./functions";
import { requireWriterById } from "./guards";
import { enforceLimit } from "./limits";
import type { DiffRef, SourceRef } from "./model";
import type { PostDiff, PostSource } from "./schema";
import {
  isFullSha,
  isSafeRepoPath,
  isValidRepoPart,
  languageFromPath,
  MAX_DIFF_LINES,
  MAX_SNIPPET_CHARS,
  MAX_SNIPPET_LINES,
  MAX_SUGGESTION_CHARS,
  MAX_SUGGESTION_LINES,
  normalizeProposal,
  repoKey,
  repoTagsFrom,
  rangesProblem,
  sliceLines,
  slicePatch,
} from "../lib/source";

/**
 * Every excerpt OpenHub shows is fetched here, by the server, from a public
 * GitHub repository at a full commit SHA. Callers send coordinates only
 * (`SourceRef`); the code is never accepted from the client.
 */

const MAX_FILE_BYTES = 2_000_000;

/** Throws a readable error unless `ref` could name lines of a public file. */
/** Validates a suggested change against the fetched original. Returns it as stored. */
export function checkProposal(original: string, raw: string): string {
  const proposed = normalizeProposal(raw);
  if (proposed.length > MAX_SUGGESTION_CHARS || proposed.split("\n").length > MAX_SUGGESTION_LINES) {
    throw new ConvexError(
      `A suggestion can be at most ${MAX_SUGGESTION_LINES} lines and ${MAX_SUGGESTION_CHARS.toLocaleString("en")} characters.`,
    );
  }
  if (proposed === normalizeProposal(original)) throw new ConvexError("The suggestion doesn't change anything.");
  return proposed;
}

export function checkRef(ref: SourceRef): void {
  const { owner, repo, commitSha, path, startLine, endLine } = ref;
  if (!isValidRepoPart(owner) || !isValidRepoPart(repo)) throw new ConvexError("Invalid repository.");
  if (!isFullSha(commitSha)) throw new ConvexError("Code must be pinned to a full commit SHA.");
  if (!isSafeRepoPath(path)) throw new ConvexError("Invalid file path.");
  if (!Number.isInteger(startLine) || !Number.isInteger(endLine) || startLine < 1 || endLine < startLine) {
    throw new ConvexError("Invalid line range.");
  }
  if (ref.ranges && ref.ranges.length > 0) {
    // Several ranges: the limit counts their lines, not the gaps between them.
    const problem = rangesProblem(ref.ranges);
    if (problem) throw new ConvexError(problem);
    if (ref.ranges[0]!.start !== startLine || ref.ranges[ref.ranges.length - 1]!.end !== endLine) {
      throw new ConvexError("Invalid line range.");
    }
    if (ref.proposed !== undefined) throw new ConvexError("A suggested change covers one range of lines.");
    return;
  }
  if (endLine - startLine + 1 > MAX_SNIPPET_LINES) {
    throw new ConvexError(`Select at most ${MAX_SNIPPET_LINES} lines.`);
  }
}

/**
 * Spends the `fetch` limit, before GitHub is called, so failing requests
 * can't be used to make the server hammer GitHub. Also refuses suspended
 * accounts before any work is done.
 */
export const spendFetch = internalMutation({
  args: { userId: v.id("users"), count: v.number() },
  returns: v.null(),
  handler: async (ctx, { userId, count }) => {
    const user = await requireWriterById(ctx, userId);
    await enforceLimit(ctx, user, "fetch", count);
    return null;
  },
});

/** A public file at a commit, from raw.githubusercontent.com without a token. */
export async function fetchFile(owner: string, repo: string, sha: string, path: string): Promise<string> {
  const encodedPath = path.split("/").map(encodeURIComponent).join("/");
  const raw = await fetch(`https://raw.githubusercontent.com/${owner}/${repo}/${sha}/${encodedPath}`);
  if (raw.status === 404) {
    throw new ConvexError("That file isn't available. Only public repositories can be quoted.");
  }
  if (!raw.ok) throw new ConvexError("GitHub didn't return the file. Try again shortly.");
  const declared = Number(raw.headers.get("content-length") ?? "0");
  if (declared > MAX_FILE_BYTES) throw new ConvexError("That file is too large to quote.");
  const text = await raw.text();
  if (text.length > MAX_FILE_BYTES || text.includes("\u0000")) {
    throw new ConvexError("That file can't be quoted.");
  }
  return text;
}

/**
 * Fetches the lines each ref names, in order. Each file is fetched once and
 * each repository's metadata once, however many refs share them. Throws if
 * any ref fails, so a post is published with all its code or not at all.
 */
export async function fetchSources(ctx: ActionCtx, userId: Id<"users">, refs: SourceRef[]): Promise<PostSource[]> {
  refs.forEach(checkRef);
  const fileKey = (r: SourceRef) => `${r.owner}/${r.repo}@${r.commitSha.toLowerCase()}:${r.path}`.toLowerCase();
  const repoOf = (r: SourceRef) => `${r.owner}/${r.repo}`.toLowerCase();
  const firstOfFile = new Map<string, SourceRef>();
  const firstOfRepo = new Map<string, SourceRef>();
  for (const r of refs) {
    if (!firstOfFile.has(fileKey(r))) firstOfFile.set(fileKey(r), r);
    if (!firstOfRepo.has(repoOf(r))) firstOfRepo.set(repoOf(r), r);
  }
  if (firstOfFile.size === 0) return [];
  await ctx.runMutation(internal.quote.spendFetch, { userId, count: firstOfFile.size });
  // Files come from raw.githubusercontent.com without any token, so only public files can be read.
  const user = await userToken(ctx, userId);
  const [texts, metaList] = await Promise.all([
    Promise.all([...firstOfFile.values()].map((r) => fetchFile(r.owner, r.repo, r.commitSha, r.path))),
    Promise.all([...firstOfRepo.values()].map((r) => fetchRepoMeta(r.owner, r.repo, user))),
  ]);
  const files = new Map([...firstOfFile.keys()].map((k, i) => [k, texts[i]!]));
  const metas = new Map([...firstOfRepo.keys()].map((k, i) => [k, metaList[i] ?? null]));
  // Remember each public repository's topics and language, so the post can be tagged.
  const repoTags = metaList
    .filter((m) => m !== null && !m.private)
    .map((m) => ({ repoKey: repoKey(m!.owner, m!.repo), tags: repoTagsFrom(m!.topics, m!.language) }));
  if (repoTags.length > 0) await ctx.runMutation(internal.tags.saveRepoTags, { repos: repoTags });

  const out: PostSource[] = [];
  for (const r of refs) {
    const text = files.get(fileKey(r))!;
    const ranges = r.ranges && r.ranges.length > 1 ? r.ranges : null;
    // Several ranges keep only their own lines, one after another (`segmentsOf` splits them again).
    const pieces = (ranges ?? [{ start: r.startLine, end: r.endLine }]).map((x) => sliceLines(text, x));
    if (pieces.some((x) => x === null)) throw new ConvexError("Those lines don't exist at this commit.");
    const code = pieces.join("\n");
    if (code.length > MAX_SNIPPET_CHARS) throw new ConvexError("That selection is too long to quote.");
    const meta = metas.get(repoOf(r)) ?? null;
    if (meta?.private) throw new ConvexError("Only public repositories can be quoted.");
    const proposed = r.proposed === undefined ? undefined : checkProposal(code, r.proposed);
    out.push({
      kind: "lines",
      provider: "github",
      owner: meta?.owner ?? r.owner,
      repo: meta?.repo ?? r.repo,
      commitSha: r.commitSha.toLowerCase(),
      ref: r.ref && r.ref.length <= 200 ? r.ref : null,
      path: r.path,
      startLine: r.startLine,
      endLine: r.endLine,
      language: languageFromPath(r.path),
      code,
      license: meta?.license ?? null,
      ...(proposed === undefined ? {} : { proposed }),
      ...(ranges ? { ranges: ranges.map((x) => ({ start: x.start, end: x.end })) } : {}),
    });
  }
  return out;
}

/**
 * Fetches one file's change for a diff post, at full SHAs, from a public
 * repository only. A patch over `MAX_DIFF_LINES` is refused rather than
 * cut, so a post never shows part of a change as if it were all of it.
 */
/** Throws a readable error unless `ref` could name one file's change in public repositories. */
export function checkDiffRef(ref: DiffRef): void {
  const { owner, repo, baseSha, headSha, path } = ref;
  const fork = ref.fork ?? null;
  if (!isValidRepoPart(owner) || !isValidRepoPart(repo)) throw new ConvexError("Invalid repository.");
  if (fork && (!isValidRepoPart(fork.owner) || !isValidRepoPart(fork.repo) || baseSha === null)) {
    throw new ConvexError("Invalid fork.");
  }
  if (!isFullSha(headSha) || (baseSha !== null && !isFullSha(baseSha))) {
    throw new ConvexError("A change must be pinned to full commit SHAs.");
  }
  if (!isSafeRepoPath(path)) throw new ConvexError("Invalid file path.");
  const section = ref.section ?? null;
  if (
    section &&
    (!Number.isInteger(section.start) ||
      !Number.isInteger(section.end) ||
      section.start < 1 ||
      section.end < section.start ||
      section.end - section.start + 1 > MAX_DIFF_LINES)
  ) {
    throw new ConvexError("Invalid section of the change.");
  }
}

export async function fetchDiff(ctx: ActionCtx, userId: Id<"users">, ref: DiffRef): Promise<PostDiff> {
  checkDiffRef(ref);
  const { owner, repo, baseSha, headSha, path } = ref;
  const fork = ref.fork ?? null;
  await ctx.runMutation(internal.quote.spendFetch, { userId, count: 1 });
  const user = await userToken(ctx, userId);
  const meta = await fetchRepoMeta(owner, repo, user);
  if (meta === null) throw new ConvexError("That repository isn't available.");
  if (meta.private) throw new ConvexError("Only public repositories can be quoted.");
  // The head's fork must be public too: its commits are what the diff shows.
  const forkMeta = fork ? await fetchRepoMeta(fork.owner, fork.repo, user) : null;
  if (fork && forkMeta === null) throw new ConvexError("That fork isn't available.");
  if (forkMeta?.private) throw new ConvexError("Only public repositories can be quoted.");
  const change = await fetchChangedFile(
    owner,
    repo,
    baseSha?.toLowerCase() ?? null,
    headSha.toLowerCase(),
    path,
    forkMeta ? { owner: forkMeta.owner, repo: forkMeta.repo } : null,
    user,
  );
  // A section is cut from the patch fetched here, never taken from the client.
  const section = ref.section ?? null;
  let shown = change;
  if (section) {
    const cut = slicePatch(change.patch, section);
    if (!cut) throw new ConvexError("Choose lines of the change that include an added or removed line.");
    shown = { ...change, ...cut };
  }
  if (shown.patch.split("\n").length > MAX_DIFF_LINES) {
    throw new ConvexError(
      section
        ? `That section is too long to post: ${MAX_DIFF_LINES} lines at most.`
        : `That change is too long to post: ${MAX_DIFF_LINES} lines at most. Post a section of it from the reader's compare view.`,
    );
  }
  await ctx.runMutation(internal.tags.saveRepoTags, {
    repos: [{ repoKey: repoKey(meta.owner, meta.repo), tags: repoTagsFrom(meta.topics, meta.language) }],
  });
  return {
    provider: "github",
    owner: meta.owner,
    repo: meta.repo,
    baseSha: baseSha?.toLowerCase() ?? null,
    headSha: headSha.toLowerCase(),
    ...(forkMeta ? { fork: { owner: forkMeta.owner, repo: forkMeta.repo } } : {}),
    path,
    ...(section ? { section: { start: section.start, end: section.end } } : {}),
    ...shown,
    license: meta.license,
  };
}
