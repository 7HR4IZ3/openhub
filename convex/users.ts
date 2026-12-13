import { getAuthUserId } from "@convex-dev/auth/server";
import { vGithubProfile } from "@convex-dev/auth/methods/github/server";
import { v } from "convex/values";
import { internalMutation, internalQuery, query } from "./_generated/server";
import { vPublicUser, toPublicUser } from "./model";

const vMethod = v.object({ name: v.literal("github"), profile: vGithubProfile });

export const createUser = internalMutation({
  args: { method: vMethod },
  returns: v.id("users"),
  handler: async (ctx, { method }) => {
    const p = method.profile;
    return await ctx.db.insert("users", {
      githubId: p.id,
      login: p.login,
      name: p.name ?? null,
      avatarUrl: p.avatarUrl ?? null,
    });
  },
});

/** Keeps the GitHub login, name and avatar current on every sign-in. */
export const onSignIn = internalMutation({
  args: { method: vMethod, userId: v.id("users") },
  returns: v.null(),
  handler: async (ctx, { method, userId }) => {
    const p = method.profile;
    await ctx.db.patch(userId, {
      login: p.login,
      name: p.name ?? null,
      avatarUrl: p.avatarUrl ?? null,
    });
    return null;
  },
});

export const viewer = query({
  args: {},
  returns: v.union(vPublicUser, v.null()),
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) return null;
    const user = await ctx.db.get(userId);
    return user ? toPublicUser(user) : null;
  },
});

export const byLogin = query({
  args: { login: v.string() },
  returns: v.union(vPublicUser, v.null()),
  handler: async (ctx, { login }) => {
    const user = await ctx.db
      .query("users")
      .withIndex("by_login", (q) => q.eq("login", login))
      .first();
    return user ? toPublicUser(user) : null;
  },
});

/** The signed-in user's id, for actions (auth carries through `runQuery`). */
export const currentUserId = internalQuery({
  args: {},
  returns: v.union(v.id("users"), v.null()),
  handler: async (ctx) => await getAuthUserId(ctx),
});
