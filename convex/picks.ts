import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction, query } from "./_generated/server";
import { internalMutation, mutation } from "./functions";
import { githubApi } from "./github";
import { requireRole } from "./guards";
import {
  choosePicks,
  isValidLanguage,
  PICK_CANDIDATES,
  PICK_COUNT,
  PICK_LANGUAGES,
  pickSearchQuery,
  readableScore,
  repoKey,
} from "../lib/source";

/**
 * Readable picks (F40): "Good first reads" on Explore. A daily cron runs
 * one GitHub search per language with the server token, reads the root
 * folder of the top results, scores them (`readableScore`) and stores the
 * best. Only public repositories come back from search, and private ones
 * are skipped all the same.
 */

const vPick = v.object({
  repoKey: v.string(),
  owner: v.string(),
  repo: v.string(),
  ownerAvatar: v.union(v.string(), v.null()),
  language: v.string(),
  description: v.union(v.string(), v.null()),
  stars: v.number(),
  license: v.union(v.string(), v.null()),
  score: v.number(),
  reasons: v.array(v.string()),
});

type Pick = typeof vPick.type;

type SearchItem = {
  name: string;
  owner: { login: string; avatar_url?: string };
  private: boolean;
  fork: boolean;
  archived: boolean;
  size: number;
  stargazers_count: number;
  description: string | null;
  pushed_at: string | null;
  license: { spdx_id: string | null } | null;
};

const API = "https://api.github.com";

/** The candidates for one language, scored; empty if GitHub fails. */
async function candidates(language: string, now: number): Promise<Pick[]> {
  const q = encodeURIComponent(pickSearchQuery(language));
  let items: SearchItem[];
  try {
    const res = await githubApi(`${API}/search/repositories?q=${q}&sort=stars&order=desc&per_page=${PICK_CANDIDATES}`);
    if (!res.ok) return [];
    items = ((await res.json()) as { items?: SearchItem[] }).items ?? [];
  } catch {
    return [];
  }
  const picks = await Promise.all(
    items.slice(0, PICK_CANDIDATES).map(async (r): Promise<Pick | null> => {
      if (r.private) return null;
      let root: { name: string; dir: boolean }[] = [];
      try {
        const res = await githubApi(`${API}/repos/${r.owner.login}/${r.name}/contents/`);
        if (!res.ok) return null;
        const data = (await res.json()) as { name: string; type: string }[];
        if (!Array.isArray(data)) return null;
        root = data.map((e) => ({ name: e.name, dir: e.type === "dir" }));
      } catch {
        return null;
      }
      const spdx = r.license?.spdx_id;
      const license = spdx && spdx !== "NOASSERTION" ? spdx : null;
      const scored = readableScore(
        {
          size: r.size,
          stars: r.stargazers_count,
          fork: r.fork,
          archived: r.archived,
          pushedAt: r.pushed_at,
          license: license !== null,
          root,
        },
        now,
      );
      if (!scored) return null;
      return {
        repoKey: repoKey(r.owner.login, r.name),
        owner: r.owner.login,
        repo: r.name,
        ownerAvatar: r.owner.avatar_url ?? null,
        language,
        description: r.description ? r.description.slice(0, 300) : null,
        stars: r.stargazers_count,
        license,
        score: scored.score,
        reasons: scored.reasons,
      };
    }),
  );
  return picks.filter((p): p is Pick => p !== null);
}

/** The cron: searches each language and stores the best picks. */
export const refresh = internalAction({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const now = Date.now();
    const all: Pick[] = [];
    for (const language of PICK_LANGUAGES) all.push(...(await candidates(language, now)));
    const seen = new Set<string>();
    const unique = all.filter((p) => !seen.has(p.repoKey) && seen.add(p.repoKey));
    const picks = choosePicks(unique);
    // A failed day (GitHub down, rate-limited) keeps yesterday's picks.
    if (picks.length === 0) return null;
    await ctx.runMutation(internal.picks.replace, { picks });
    return null;
  },
});

/** Swaps in the new picks; hidden rows stay, updated if picked again. */
export const replace = internalMutation({
  args: { picks: v.array(vPick) },
  returns: v.null(),
  handler: async (ctx, { picks }) => {
    for (const row of await ctx.db
      .query("readablePicks")
      .withIndex("by_hidden_rank", (q) => q.eq("hidden", false))
      .collect()) {
      await ctx.db.delete(row._id);
    }
    for (const [rank, pick] of picks.slice(0, PICK_COUNT).entries()) {
      const hidden = await ctx.db
        .query("readablePicks")
        .withIndex("by_repo", (q) => q.eq("repoKey", pick.repoKey))
        .unique();
      if (hidden) await ctx.db.patch(hidden._id, { ...pick, rank });
      else await ctx.db.insert("readablePicks", { ...pick, rank, hidden: false });
    }
    return null;
  },
});

/** The shown picks, best first, optionally for one language. */
export const list = query({
  args: { language: v.optional(v.union(v.string(), v.null())), limit: v.optional(v.number()) },
  returns: v.array(vPick),
  handler: async (ctx, { language, limit }) => {
    const n = Math.max(1, Math.min(limit ?? PICK_COUNT, PICK_COUNT));
    const lang = language?.toLowerCase() ?? null;
    if (lang !== null && !isValidLanguage(lang)) return [];
    const rows = lang
      ? await ctx.db
          .query("readablePicks")
          .withIndex("by_hidden_language_rank", (q) => q.eq("hidden", false).eq("language", lang))
          .take(n)
      : await ctx.db
          .query("readablePicks")
          .withIndex("by_hidden_rank", (q) => q.eq("hidden", false))
          .take(n);
    return rows.map((r) => ({
      repoKey: r.repoKey,
      owner: r.owner,
      repo: r.repo,
      ownerAvatar: r.ownerAvatar,
      language: r.language,
      description: r.description,
      stars: r.stars,
      license: r.license,
      score: r.score,
      reasons: r.reasons,
    }));
  },
});

/** Admins only: keeps a pick out of the list (or lets it back in). */
export const hide = mutation({
  args: { repoKey: v.string(), hidden: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { repoKey: key, hidden }) => {
    await requireRole(ctx, "admin");
    const row = await ctx.db
      .query("readablePicks")
      .withIndex("by_repo", (q) => q.eq("repoKey", key))
      .unique();
    if (row === null) throw new ConvexError("That repository isn't a pick.");
    await ctx.db.patch(row._id, { hidden });
    return null;
  },
});

/** Admins only: the hidden picks, so they can be shown again; empty for anyone else. */
export const hiddenPicks = query({
  args: {},
  returns: v.array(v.object({ repoKey: v.string(), owner: v.string(), repo: v.string() })),
  handler: async (ctx) => {
    try {
      await requireRole(ctx, "admin");
    } catch {
      return [];
    }
    const rows = await ctx.db
      .query("readablePicks")
      .withIndex("by_hidden_rank", (q) => q.eq("hidden", true))
      .take(100);
    return rows.map((r) => ({ repoKey: r.repoKey, owner: r.owner, repo: r.repo }));
  },
});
