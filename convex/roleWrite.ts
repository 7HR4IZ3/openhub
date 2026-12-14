import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { ROLE_REFRESH_MS } from "../lib/roles";

/*
 * Asking for a maintainer-badge check (F47). Kept apart from roles.ts, which
 * imports the wrapped mutations that import the triggers that call this.
 */

/**
 * Asks for a check of who `userId` is to `repoKey`, unless one is fresh or
 * already on its way. The row is claimed first, so a burst of posts asks once.
 */
export async function requestRoleCheck(ctx: MutationCtx, repoKey: string, userId: Id<"users">, delayMs = 0) {
  const row = await ctx.db
    .query("repoRoles")
    .withIndex("by_pair", (q) => q.eq("repoKey", repoKey).eq("userId", userId))
    .unique();
  const now = Date.now();
  if (row && now - row.checkedAt < ROLE_REFRESH_MS) return;
  if (row) await ctx.db.patch(row._id, { checkedAt: now });
  else await ctx.db.insert("repoRoles", { repoKey, userId, role: null, checkedAt: now });
  await ctx.scheduler.runAfter(delayMs, internal.roles.check, { repoKey, userId });
}
