import { getAuthUserId } from "@convex-dev/auth/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction, internalQuery, query } from "./_generated/server";
import { internalMutation } from "./functions";
import { githubApi } from "./github";
import { ViewerRules } from "./visibility";
import { isRecentRelease, latestRelease, MAX_RELEASES_SHOWN, type Release } from "../lib/releases";

/*
 * Releases of followed repositories (F55, 8.5). Once a day `run` reads the
 * newest stable release of every repository someone follows, oldest check
 * first, up to `MAX_CALLS` calls; the Following feed shows the past week's.
 */

/** GitHub calls per daily run; whatever is left goes first the next day. */
export const MAX_CALLS = 400;
const SCAN_PAGE = 200;
const RECORD_BATCH = 50;
/** Followed repositories read for the feed's releases. */
const FOLLOWS_READ = 200;

const vRepo = v.object({
  repoKey: v.string(),
  owner: v.string(),
  repo: v.string(),
  checkedAt: v.union(v.number(), v.null()),
});
const vRelease = v.object({
  tag: v.string(),
  name: v.union(v.string(), v.null()),
  url: v.string(),
  publishedAt: v.number(),
  previousTag: v.union(v.string(), v.null()),
});

/** One page of followed repositories, with when their release was last read. */
export const scanPage = internalQuery({
  args: { cursor: v.union(v.string(), v.null()) },
  returns: v.object({ page: v.array(vRepo), isDone: v.boolean(), continueCursor: v.string() }),
  handler: async (ctx, { cursor }) => {
    const result = await ctx.db.query("repoStats").paginate({ numItems: SCAN_PAGE, cursor });
    const page = [];
    for (const s of result.page) {
      if (s.followerCount <= 0) continue;
      const row = await ctx.db
        .query("releases")
        .withIndex("by_repo", (q) => q.eq("repoKey", s.repoKey))
        .unique();
      page.push({ repoKey: s.repoKey, owner: s.owner, repo: s.repo, checkedAt: row?.checkedAt ?? null });
    }
    return { page, isDone: result.isDone, continueCursor: result.continueCursor };
  },
});

/** Stores what a run found; `release` null clears a repository's (none, or no longer public). */
export const record = internalMutation({
  args: {
    items: v.array(
      v.object({ repoKey: v.string(), owner: v.string(), repo: v.string(), release: v.union(vRelease, v.null()) }),
    ),
  },
  returns: v.null(),
  handler: async (ctx, { items }) => {
    const now = Date.now();
    for (const { repoKey, owner, repo, release } of items) {
      const fields = {
        owner,
        repo,
        tag: release?.tag ?? null,
        name: release?.name ?? null,
        url: release?.url ?? null,
        publishedAt: release?.publishedAt ?? null,
        previousTag: release?.previousTag ?? null,
        checkedAt: now,
      };
      const row = await ctx.db
        .query("releases")
        .withIndex("by_repo", (q) => q.eq("repoKey", repoKey))
        .unique();
      if (row === null) await ctx.db.insert("releases", { repoKey, ...fields });
      else await ctx.db.patch(row._id, fields);
    }
    return null;
  },
});

/** The daily job. Uses the server token; a repository GitHub doesn't answer for is tried the next day. */
export const run = internalAction({
  args: { maxCalls: v.optional(v.number()) },
  returns: v.object({ checked: v.number(), found: v.number() }),
  handler: async (ctx, { maxCalls = MAX_CALLS }) => {
    const repos: { repoKey: string; owner: string; repo: string; checkedAt: number | null }[] = [];
    let cursor: string | null = null;
    for (;;) {
      const page: { page: typeof repos; isDone: boolean; continueCursor: string } = await ctx.runQuery(
        internal.releases.scanPage,
        { cursor },
      );
      repos.push(...page.page);
      if (page.isDone) break;
      cursor = page.continueCursor;
    }
    repos.sort((a, b) => (a.checkedAt ?? 0) - (b.checkedAt ?? 0));

    const items: { repoKey: string; owner: string; repo: string; release: Release | null }[] = [];
    for (const r of repos.slice(0, maxCalls)) {
      let res: Response;
      try {
        res = await githubApi(`https://api.github.com/repos/${r.owner}/${r.repo}/releases?per_page=10`);
      } catch {
        continue;
      }
      if (res.status === 404) {
        items.push({ repoKey: r.repoKey, owner: r.owner, repo: r.repo, release: null });
        continue;
      }
      if (!res.ok) continue;
      const release = latestRelease(r.owner, r.repo, await res.json());
      items.push({ repoKey: r.repoKey, owner: r.owner, repo: r.repo, release });
    }
    for (let i = 0; i < items.length; i += RECORD_BATCH) {
      await ctx.runMutation(internal.releases.record, { items: items.slice(i, i + RECORD_BATCH) });
    }
    return { checked: items.length, found: items.filter((i) => i.release).length };
  },
});

/**
 * The top of the Following feed: up to `MAX_RELEASES_SHOWN` releases from
 * the past week of repositories the viewer follows and hasn't muted, newest
 * first. Empty signed out.
 */
export const forFollowing = query({
  args: {},
  returns: v.array(v.object({ owner: v.string(), repo: v.string(), ...vRelease.fields })),
  handler: async (ctx) => {
    const viewerId = await getAuthUserId(ctx);
    if (viewerId === null) return [];
    const now = Date.now();
    const rules = new ViewerRules(ctx, viewerId);
    const follows = await ctx.db
      .query("repoFollows")
      .withIndex("by_user", (q) => q.eq("userId", viewerId))
      .order("desc")
      .take(FOLLOWS_READ);
    const out = [];
    for (const f of follows) {
      const row = await ctx.db
        .query("releases")
        .withIndex("by_repo", (q) => q.eq("repoKey", f.repoKey))
        .unique();
      if (!row || row.tag === null || row.url === null || row.publishedAt === null) continue;
      if (!isRecentRelease(row.publishedAt, now) || (await rules.mutedRepo(f.repoKey))) continue;
      out.push({
        owner: row.owner,
        repo: row.repo,
        tag: row.tag,
        name: row.name,
        url: row.url,
        publishedAt: row.publishedAt,
        previousTag: row.previousTag,
      });
    }
    return out.sort((a, b) => b.publishedAt - a.publishedAt).slice(0, MAX_RELEASES_SHOWN);
  },
});
