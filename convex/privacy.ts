import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import { ConvexError, v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { query, type MutationCtx } from "./_generated/server";
import { mutation } from "./functions";
import { requireUser } from "./guards";
import { enforceLimit } from "./limits";
import { toPublicUser, vPublicUser } from "./model";
import { vMuteKind, type MuteKind } from "./schema";
import { MAX_MUTED_WORDS } from "./visibility";
import { isValidRepoPart, MAX_MUTE_WORD_CHARS, normalizeMuteWord, repoKey } from "../lib/source";

/**
 * Blocking and muting. Both are open to suspended accounts: they only ever
 * reduce what reaches someone. The rules they feed live in
 * `convex/visibility.ts`, `convex/notify.ts` and the fan-out jobs.
 */

// ---------------------------------------------------------------- blocks

async function blockRow(ctx: MutationCtx, blockerId: Id<"users">, blockedId: Id<"users">) {
  return await ctx.db
    .query("blocks")
    .withIndex("by_pair", (q) => q.eq("blockerId", blockerId).eq("blockedId", blockedId))
    .unique();
}

async function removeFollow(ctx: MutationCtx, followerId: Id<"users">, followeeId: Id<"users">) {
  const row = await ctx.db
    .query("follows")
    .withIndex("by_pair", (q) => q.eq("followerId", followerId).eq("followeeId", followeeId))
    .unique();
  // The follows trigger fixes both counts and clears what came through the follow from the feed.
  if (row) await ctx.db.delete(row._id);
}

/**
 * Blocks a person: removes follows both ways (and what they brought into
 * either feed), and from then on neither sees the other's posts or can
 * reply to, quote, repost, react to, mention or follow the other.
 */
export const block = mutation({
  args: { userId: v.id("users") },
  returns: v.null(),
  handler: async (ctx, { userId }) => {
    const me = await requireUser(ctx, "block people");
    if (userId === me._id) throw new ConvexError("You can't block yourself.");
    if ((await ctx.db.get(userId)) === null) throw new ConvexError("That account doesn't exist.");
    if (await blockRow(ctx, me._id, userId)) return null;
    await enforceLimit(ctx, me, "react");
    await ctx.db.insert("blocks", { blockerId: me._id, blockedId: userId });
    await removeFollow(ctx, me._id, userId);
    await removeFollow(ctx, userId, me._id);
    return null;
  },
});

/** Unblocking restores nothing: follows stay removed. */
export const unblock = mutation({
  args: { userId: v.id("users") },
  returns: v.null(),
  handler: async (ctx, { userId }) => {
    const me = await requireUser(ctx, "unblock people");
    const row = await blockRow(ctx, me._id, userId);
    if (row) await ctx.db.delete(row._id);
    return null;
  },
});

/** People the viewer blocks, most recent first. */
export const blocked = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(vPublicUser),
  handler: async (ctx, { paginationOpts }) => {
    const me = await requireUser(ctx, "see who you block");
    const page = await ctx.db
      .query("blocks")
      .withIndex("by_blocker", (q) => q.eq("blockerId", me._id))
      .order("desc")
      .paginate(paginationOpts);
    const users = [];
    for (const b of page.page) {
      const user = await ctx.db.get(b.blockedId);
      if (user) users.push(toPublicUser(user));
    }
    return { ...page, page: users };
  },
});

// ---------------------------------------------------------------- mutes

async function setMute(ctx: MutationCtx, userId: Id<"users">, kind: MuteKind, value: string, muted: boolean) {
  const row = await ctx.db
    .query("mutes")
    .withIndex("by_user_kind_value", (q) => q.eq("userId", userId).eq("kind", kind).eq("value", value))
    .unique();
  if (!muted) {
    if (row) await ctx.db.delete(row._id);
    return;
  }
  if (row) return;
  const user = (await ctx.db.get(userId))!;
  await enforceLimit(ctx, user, "react");
  await ctx.db.insert("mutes", { userId, kind, value });
}

/** Mutes or unmutes an account: its posts and reposts leave your feeds and its notifications stop. */
export const muteUser = mutation({
  args: { userId: v.id("users"), muted: v.boolean() },
  returns: v.boolean(),
  handler: async (ctx, { userId, muted }) => {
    const me = await requireUser(ctx, "mute people");
    if (userId === me._id) throw new ConvexError("You can't mute yourself.");
    if (muted && (await ctx.db.get(userId)) === null) throw new ConvexError("That account doesn't exist.");
    await setMute(ctx, me._id, "user", userId, muted);
    return muted;
  },
});

/** Mutes or unmutes a repository: posts about it leave your feeds. */
export const muteRepo = mutation({
  args: { owner: v.string(), repo: v.string(), muted: v.boolean() },
  returns: v.boolean(),
  handler: async (ctx, { owner, repo, muted }) => {
    const me = await requireUser(ctx, "mute repositories");
    if (!isValidRepoPart(owner) || !isValidRepoPart(repo)) throw new ConvexError("Invalid repository.");
    await setMute(ctx, me._id, "repo", repoKey(owner, repo), muted);
    return muted;
  },
});

/** Mutes a word or phrase: posts containing it as a whole word, in any case, leave your feeds. */
export const muteWord = mutation({
  args: { word: v.string() },
  returns: v.string(),
  handler: async (ctx, { word }) => {
    const me = await requireUser(ctx, "mute words");
    const value = normalizeMuteWord(word);
    if (value === null) throw new ConvexError(`Enter a word or phrase of up to ${MAX_MUTE_WORD_CHARS} characters.`);
    const existing = await ctx.db
      .query("mutes")
      .withIndex("by_user_kind_value", (q) => q.eq("userId", me._id).eq("kind", "word"))
      .take(MAX_MUTED_WORDS);
    if (existing.some((m) => m.value === value)) return value;
    if (existing.length >= MAX_MUTED_WORDS) {
      throw new ConvexError(`You can mute up to ${MAX_MUTED_WORDS} words. Remove one first.`);
    }
    await setMute(ctx, me._id, "word", value, true);
    return value;
  },
});

/** Removes one of your mutes, from the settings list. */
export const unmute = mutation({
  args: { muteId: v.id("mutes") },
  returns: v.null(),
  handler: async (ctx, { muteId }) => {
    const me = await requireUser(ctx, "change your mutes");
    const row = await ctx.db.get(muteId);
    if (row && row.userId === me._id) await ctx.db.delete(muteId);
    return null;
  },
});

/** The viewer's mutes of one kind, alphabetically (by id for accounts). */
export const mutes = query({
  args: { kind: vMuteKind, paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(
    v.object({
      _id: v.id("mutes"),
      /** The word, "owner/repo", or the account's login. */
      label: v.string(),
      user: v.union(vPublicUser, v.null()),
    }),
  ),
  handler: async (ctx, { kind, paginationOpts }) => {
    const me = await requireUser(ctx, "see your mutes");
    const page = await ctx.db
      .query("mutes")
      .withIndex("by_user_kind_value", (q) => q.eq("userId", me._id).eq("kind", kind))
      .paginate(paginationOpts);
    const rows = [];
    for (const m of page.page) {
      if (m.kind === "user") {
        const id = ctx.db.normalizeId("users", m.value);
        const user = id === null ? null : await ctx.db.get(id);
        if (user) rows.push({ _id: m._id, label: user.login, user: toPublicUser(user) });
      } else {
        rows.push({ _id: m._id, label: m.kind === "repo" ? m.value.replace(/^github:/, "") : m.value, user: null });
      }
    }
    return { ...page, page: rows };
  },
});
