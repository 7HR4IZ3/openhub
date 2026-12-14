import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalAction, internalQuery, type ActionCtx } from "./_generated/server";
import { internalMutation } from "./functions";
import { githubApi } from "./github";
import { vRepoRole } from "./schema";
import {
  decideRole,
  ROLE_REFRESH_BATCH,
  ROLE_REFRESH_MS,
  ROLE_RETRY_MS,
  TOP_CONTRIBUTORS,
  type RepoRole,
} from "../lib/roles";

/*
 * Maintainer badges (F47). When someone posts about a repository, GitHub is
 * asked who they are to it; the answer is kept in `repoRoles` and shown as a
 * badge on their posts about that repository only. Answers older than a week
 * are checked again by a daily job. Public facts only: the repository's
 * owner, the organization's public members, and its top contributors.
 */

/** The person's GitHub account id and login. */
export const account = internalQuery({
  args: { userId: v.id("users") },
  returns: v.union(v.object({ githubId: v.string(), login: v.string() }), v.null()),
  handler: async (ctx, { userId }) => {
    const user = await ctx.db.get(userId);
    return user ? { githubId: user.githubId, login: user.login } : null;
  },
});

function rateLimited(res: Response): boolean {
  return (res.status === 403 || res.status === 429) && res.headers.get("x-ratelimit-remaining") === "0";
}

/** What GitHub says the person is to the repository; "error" when it didn't answer. Uses the server token. */
export async function lookupRole(
  owner: string,
  repo: string,
  githubId: string,
  login: string,
): Promise<RepoRole | null | "error"> {
  try {
    const res = await githubApi(`https://api.github.com/repos/${owner}/${repo}`);
    if (res.status === 404 || res.status === 451) return null;
    if (!res.ok) return "error";
    const data = (await res.json()) as { private?: boolean; owner?: { id?: number; login?: string; type?: string } };
    const facts = {
      githubId,
      repoPrivate: data.private !== false,
      repoOwnerId: String(data.owner?.id ?? ""),
      repoOwnerType: data.owner?.type ?? "User",
      publicMember: null,
      contributorIds: null,
    };
    if (facts.repoPrivate) return null;
    const direct = decideRole(facts);
    if (direct) return direct;
    if (facts.repoOwnerType === "Organization" && data.owner?.login) {
      const member = await githubApi(
        `https://api.github.com/orgs/${encodeURIComponent(data.owner.login)}/public_members/${encodeURIComponent(login)}`,
      );
      if (member.status === 204) return decideRole({ ...facts, publicMember: true });
      if (member.status !== 404) return "error";
    }
    const list = await githubApi(
      `https://api.github.com/repos/${owner}/${repo}/contributors?per_page=${TOP_CONTRIBUTORS}`,
    );
    // An empty repository answers 204; one too large to list answers 403 without being rate limited.
    if (list.status === 204) return null;
    if (rateLimited(list) || list.status >= 500) return "error";
    if (!list.ok) return null;
    const people = (await list.json()) as { id?: number }[];
    const ids = Array.isArray(people) ? people.map((p) => String(p.id ?? "")) : [];
    return decideRole({ ...facts, contributorIds: ids });
  } catch {
    return "error";
  }
}

/** Saves an answer; when GitHub didn't answer, the pair is due again in an hour (the next daily run, or their next post). */
export const record = internalMutation({
  args: {
    repoKey: v.string(),
    userId: v.id("users"),
    role: v.union(vRepoRole, v.null()),
    failed: v.boolean(),
  },
  returns: v.null(),
  handler: async (ctx, { repoKey, userId, role, failed }) => {
    const row = await ctx.db
      .query("repoRoles")
      .withIndex("by_pair", (q) => q.eq("repoKey", repoKey).eq("userId", userId))
      .unique();
    const now = Date.now();
    // A failure keeps the last known role, so a badge doesn't flicker while GitHub is down.
    const fields = failed ? { checkedAt: now - ROLE_REFRESH_MS + ROLE_RETRY_MS } : { role, checkedAt: now };
    if (row) await ctx.db.patch(row._id, fields);
    else await ctx.db.insert("repoRoles", { repoKey, userId, role: failed ? null : role, checkedAt: fields.checkedAt });
    return null;
  },
});

async function checkOne(ctx: ActionCtx, repoKey: string, userId: Id<"users">): Promise<void> {
  const who: { githubId: string; login: string } | null = await ctx.runQuery(internal.roles.account, { userId });
  const [owner, repo] = repoKey.replace(/^github:/, "").split("/");
  if (!who || !owner || !repo) {
    await ctx.runMutation(internal.roles.record, { repoKey, userId, role: null, failed: false });
    return;
  }
  const role = await lookupRole(owner, repo, who.githubId, who.login);
  await ctx.runMutation(internal.roles.record, {
    repoKey,
    userId,
    role: role === "error" ? null : role,
    failed: role === "error",
  });
}

export const check = internalAction({
  args: { repoKey: v.string(), userId: v.id("users") },
  returns: v.null(),
  handler: async (ctx, { repoKey, userId }): Promise<null> => {
    await checkOne(ctx, repoKey, userId);
    return null;
  },
});

/** The oldest answers due for another look. */
export const stale = internalQuery({
  args: { before: v.number(), limit: v.number() },
  returns: v.array(v.object({ repoKey: v.string(), userId: v.id("users") })),
  handler: async (ctx, { before, limit }) => {
    const rows = await ctx.db
      .query("repoRoles")
      .withIndex("by_checked", (q) => q.lt("checkedAt", before))
      .take(limit);
    return rows.map((r) => ({ repoKey: r.repoKey, userId: r.userId }));
  },
});

/** Daily: checks again the answers that are a week old, oldest first, at most `ROLE_REFRESH_BATCH`. */
export const refresh = internalAction({
  args: {},
  returns: v.number(),
  handler: async (ctx): Promise<number> => {
    const due: { repoKey: string; userId: Id<"users"> }[] = await ctx.runQuery(internal.roles.stale, {
      before: Date.now() - ROLE_REFRESH_MS,
      limit: ROLE_REFRESH_BATCH,
    });
    for (const { repoKey, userId } of due) await checkOne(ctx, repoKey, userId);
    return due.length;
  },
});
