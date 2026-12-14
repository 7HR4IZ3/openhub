import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { action, internalAction, internalQuery, query } from "./_generated/server";
import { internalMutation } from "./functions";
import { fetchBranchHead, fetchRepoState } from "./github";
import { requireUser } from "./guards";
import { notifySystem } from "./notify";
import { fetchSources } from "./quote";
import { vCheckStatus, vCurrentLines, vPostSource, type PostSource } from "./schema";
import {
  checkLines,
  MAX_CHECK_CALLS,
  MAX_CHECKED_PER_PERSON,
  shouldAlert,
  type CheckResult,
  type CheckStatus,
  type CurrentLines,
} from "../lib/code-check";
import { encodePath } from "../lib/source";

/*
 * "This code changed" (F29). Once a day every saved snippet is compared
 * with the newest commit of the branch it was saved from: one call for the
 * repository, one for the branch head, and one per file only when the head
 * has moved. What a check finds is kept in `snippetChecks`; a change, a
 * deleted file or a repository that went private notifies the owner once.
 */

const SCAN_PAGE = 200;
const RECORD_BATCH = 100;
const MAX_FILE_BYTES = 2_000_000;

const vLastCheck = v.object({
  headSha: v.string(),
  status: vCheckStatus,
  current: v.union(vCurrentLines, v.null()),
  checkedAt: v.number(),
});

const vScanned = v.object({
  snippetId: v.id("snippets"),
  ownerId: v.id("users"),
  source: vPostSource,
  check: v.union(vLastCheck, v.null()),
});
type Scanned = {
  snippetId: Id<"snippets">;
  ownerId: Id<"users">;
  source: PostSource;
  check: { headSha: string; status: CheckStatus; current: CurrentLines | null; checkedAt: number } | null;
};

/** A page of saved snippets, newest first, with their last check. Unavailable ones are never checked again. */
export const scanPage = internalQuery({
  args: { cursor: v.union(v.string(), v.null()) },
  returns: v.object({ page: v.array(vScanned), isDone: v.boolean(), continueCursor: v.string() }),
  handler: async (ctx, { cursor }) => {
    const result = await ctx.db.query("snippets").order("desc").paginate({ numItems: SCAN_PAGE, cursor });
    const page: Scanned[] = [];
    for (const s of result.page) {
      const check = await ctx.db
        .query("snippetChecks")
        .withIndex("by_snippet", (q) => q.eq("snippetId", s._id))
        .unique();
      if (check?.status === "unavailable") continue;
      page.push({
        snippetId: s._id,
        ownerId: s.ownerId,
        source: s.source,
        check: check
          ? { headSha: check.headSha, status: check.status, current: check.current, checkedAt: check.checkedAt }
          : null,
      });
    }
    return { page, isDone: result.isDone, continueCursor: result.continueCursor };
  },
});

const vResult = v.object({
  snippetId: v.id("snippets"),
  branch: v.string(),
  headSha: v.string(),
  status: vCheckStatus,
  current: v.union(vCurrentLines, v.null()),
});
type Result = { snippetId: Id<"snippets">; branch: string; headSha: string } & CheckResult;

/** Saves checks, and notifies each owner of a change not already reported. */
export const record = internalMutation({
  args: { results: v.array(vResult) },
  returns: v.number(),
  handler: async (ctx, { results }) => {
    let alerts = 0;
    const now = Date.now();
    for (const r of results) {
      const snippet = await ctx.db.get(r.snippetId);
      if (snippet === null) continue;
      const previous = await ctx.db
        .query("snippetChecks")
        .withIndex("by_snippet", (q) => q.eq("snippetId", r.snippetId))
        .unique();
      const fields = {
        branch: r.branch,
        headSha: r.headSha,
        status: r.status,
        current: r.current,
        checkedAt: now,
      };
      if (previous === null) {
        await ctx.db.insert("snippetChecks", { snippetId: r.snippetId, ownerId: snippet.ownerId, ...fields });
      } else {
        await ctx.db.patch(previous._id, fields);
      }
      if (shouldAlert(previous, r)) {
        const sent = await notifySystem(ctx, {
          userId: snippet.ownerId,
          kind: "code_changed",
          groupKey: `code:${r.snippetId}`,
          snippetId: r.snippetId,
        });
        if (sent) alerts += 1;
      }
    }
    return alerts;
  },
});

/** A file at a commit from raw.githubusercontent.com (public files only): null when it is gone. */
async function fetchRaw(owner: string, repo: string, sha: string, path: string): Promise<string | null> {
  const res = await fetch(`https://raw.githubusercontent.com/${owner}/${repo}/${sha}/${encodePath(path)}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
  const text = await res.text();
  if (text.length > MAX_FILE_BYTES || text.includes("\u0000")) throw new Error("not a text file");
  return text;
}

type Group = { owner: string; repo: string; ref: string | null; items: Scanned[]; oldest: number };

/**
 * The daily check. Groups snippets by repository and branch, oldest check
 * first, and stops at `MAX_CHECK_CALLS` calls to GitHub; whatever is left
 * goes first the next day. Each person's newest `MAX_CHECKED_PER_PERSON`
 * snippets are checked. A group GitHub doesn't answer for is tried again
 * the next day.
 */
export const run = internalAction({
  args: { maxCalls: v.optional(v.number()) },
  returns: v.object({ checked: v.number(), alerts: v.number(), calls: v.number() }),
  handler: async (ctx, { maxCalls = MAX_CHECK_CALLS }) => {
    const perOwner = new Map<string, number>();
    const groups = new Map<string, Group>();
    let cursor: string | null = null;
    for (;;) {
      const page: { page: Scanned[]; isDone: boolean; continueCursor: string } = await ctx.runQuery(
        internal.codeChecks.scanPage,
        { cursor },
      );
      for (const item of page.page) {
        const seen = (perOwner.get(item.ownerId) ?? 0) + 1;
        perOwner.set(item.ownerId, seen);
        if (seen > MAX_CHECKED_PER_PERSON) continue;
        const s = item.source;
        const key = `${s.owner}/${s.repo}@${s.ref ?? ""}`.toLowerCase();
        const group = groups.get(key) ?? { owner: s.owner, repo: s.repo, ref: s.ref, items: [], oldest: Infinity };
        group.items.push(item);
        group.oldest = Math.min(group.oldest, item.check?.checkedAt ?? 0);
        groups.set(key, group);
      }
      if (page.isDone) break;
      cursor = page.continueCursor;
    }

    let calls = 0;
    const results: Result[] = [];
    const repos = new Map<string, Awaited<ReturnType<typeof fetchRepoState>>>();
    for (const group of [...groups.values()].sort((a, b) => a.oldest - b.oldest)) {
      if (calls >= maxCalls) break;
      const repoName = `${group.owner}/${group.repo}`.toLowerCase();
      let state = repos.get(repoName);
      if (!state) {
        calls += 1;
        state = await fetchRepoState(group.owner, group.repo);
        repos.set(repoName, state);
      }
      if (state.state === "error") continue;
      if (state.state === "gone") {
        for (const item of group.items) {
          const headSha = item.check?.headSha ?? item.source.commitSha;
          results.push({
            snippetId: item.snippetId,
            branch: group.ref ?? "",
            headSha,
            status: "unavailable",
            current: null,
          });
        }
        continue;
      }
      // A branch that is gone is compared with the default branch instead.
      let branch = group.ref ?? state.defaultBranch;
      let head: string | null;
      try {
        if (calls >= maxCalls) break;
        calls += 1;
        head = await fetchBranchHead(group.owner, group.repo, branch);
        if (head === null && branch !== state.defaultBranch && calls < maxCalls) {
          branch = state.defaultBranch;
          calls += 1;
          head = await fetchBranchHead(group.owner, group.repo, branch);
        }
      } catch {
        continue;
      }
      if (head === null) continue;

      // Only snippets the head has moved past since their last check need their file.
      const stale = group.items.filter((i) => i.source.commitSha !== head && i.check?.headSha !== head);
      for (const item of group.items) {
        if (stale.includes(item)) continue;
        // Unchanged since the last check: keep what it found, with a new date.
        const kept: CheckResult =
          item.source.commitSha === head
            ? { status: "same", current: null }
            : { status: item.check!.status, current: item.check!.current };
        results.push({ snippetId: item.snippetId, branch, headSha: head, ...kept });
      }
      const paths = [...new Set(stale.map((i) => i.source.path))];
      for (const path of paths) {
        if (calls >= maxCalls) break;
        calls += 1;
        let text: string | null;
        try {
          text = await fetchRaw(group.owner, group.repo, head, path);
        } catch {
          continue;
        }
        for (const item of stale) {
          if (item.source.path !== path) continue;
          results.push({ snippetId: item.snippetId, branch, headSha: head, ...checkLines(item.source, text) });
        }
      }
    }

    let alerts = 0;
    for (let i = 0; i < results.length; i += RECORD_BATCH) {
      alerts += await ctx.runMutation(internal.codeChecks.record, { results: results.slice(i, i + RECORD_BATCH) });
    }
    return { checked: results.length, alerts, calls };
  },
});

// ---------------------------------------------------------------- the change page

const vChangeView = v.object({
  snippetId: v.id("snippets"),
  source: vPostSource,
  note: v.union(v.string(), v.null()),
  check: v.union(
    v.object({
      branch: v.string(),
      headSha: v.string(),
      status: vCheckStatus,
      current: v.union(vCurrentLines, v.null()),
      checkedAt: v.number(),
    }),
    v.null(),
  ),
});

/** A saved snippet beside its lines now, for its owner only. Null when it isn't theirs or is gone. */
export const get = query({
  args: { snippetId: v.id("snippets") },
  returns: v.union(vChangeView, v.null()),
  handler: async (ctx, { snippetId }) => {
    const user = await requireUser(ctx, "see your library");
    const snippet = await ctx.db.get(snippetId);
    if (snippet === null || snippet.ownerId !== user._id) return null;
    const check = await ctx.db
      .query("snippetChecks")
      .withIndex("by_snippet", (q) => q.eq("snippetId", snippetId))
      .unique();
    return {
      snippetId,
      source: snippet.source,
      note: snippet.note,
      check: check
        ? {
            branch: check.branch,
            headSha: check.headSha,
            status: check.status,
            current: check.current,
            checkedAt: check.checkedAt,
          }
        : null,
    };
  },
});

export const ownCheck = internalQuery({
  args: { userId: v.id("users"), snippetId: v.id("snippets") },
  returns: v.union(
    v.object({
      source: vPostSource,
      headSha: v.string(),
      branch: v.string(),
      current: v.union(vCurrentLines, v.null()),
    }),
    v.null(),
  ),
  handler: async (ctx, { userId, snippetId }) => {
    const snippet = await ctx.db.get(snippetId);
    if (snippet === null || snippet.ownerId !== userId) return null;
    const check = await ctx.db
      .query("snippetChecks")
      .withIndex("by_snippet", (q) => q.eq("snippetId", snippetId))
      .unique();
    if (check === null || (check.status !== "changed" && check.status !== "moved")) return null;
    return { source: snippet.source, headSha: check.headSha, branch: check.branch, current: check.current };
  },
});

/**
 * Saves the snippet again at the commit it was checked against, with its
 * lines as they are there. The server fetches them, as for any snippet.
 */
export const resave = action({
  args: { snippetId: v.id("snippets") },
  returns: v.null(),
  handler: async (ctx, { snippetId }): Promise<null> => {
    const userId = await ctx.runQuery(internal.users.currentUserId, {});
    if (userId === null) throw new ConvexError("Sign in to edit snippets.");
    const check = await ctx.runQuery(internal.codeChecks.ownCheck, { userId, snippetId });
    if (check === null || check.current === null) throw new ConvexError("There's nothing newer to save.");
    const old = check.source;
    const [source] = await fetchSources(ctx, userId, [
      {
        owner: old.owner,
        repo: old.repo,
        commitSha: check.headSha,
        ref: old.ref ?? check.branch,
        path: old.path,
        startLine: check.current.startLine,
        endLine: check.current.endLine,
      },
    ]);
    // Replacing the source drops the check; tomorrow's finds the new lines the same.
    await ctx.runMutation(internal.snippets.replaceSource, { userId, snippetId, source: source! });
    return null;
  },
});
