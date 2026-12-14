import { getAuthUserId } from "@convex-dev/auth/server";
import { vGithubProfile } from "@convex-dev/auth/methods/github/server";
import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { env, internalQuery, query, type QueryCtx } from "./_generated/server";
import { internalMutation, mutation } from "./functions";
import { parseLogins, requireUser, requireWriter, roleOf } from "./guards";
import { vPostView, vPublicUser, toPublicUser } from "./model";
import { vAlertKind, vRole } from "./schema";
import { hasMute, toVisibleViews } from "./visibility";
import { listedCount } from "./collections";
import { MAX_BIO, normalizeWebsite, userSearchText } from "../lib/source";

const vMethod = v.object({ name: v.literal("github"), profile: vGithubProfile });

/** Whether `ADMIN_GITHUB_LOGINS` names this GitHub login. */
function isListedAdmin(login: string): boolean {
  return parseLogins(env.ADMIN_GITHUB_LOGINS).has(login.toLowerCase());
}

export const createUser = internalMutation({
  args: { method: vMethod },
  returns: v.id("users"),
  handler: async (ctx, { method }) => {
    const p = method.profile;
    const userId = await ctx.db.insert("users", {
      githubId: p.id,
      login: p.login,
      loginLower: p.login.toLowerCase(),
      name: p.name ?? null,
      avatarUrl: p.avatarUrl ?? null,
      searchText: userSearchText(p.login, p.name ?? null),
      role: isListedAdmin(p.login) ? "admin" : "user",
      suspendedAt: null,
    });
    // Who they follow on GitHub, and who follows them there (F55).
    await ctx.scheduler.runAfter(0, internal.network.onJoin, { userId });
    return userId;
  },
});

/**
 * Keeps the GitHub login, name and avatar current on every sign-in, and
 * promotes logins listed in `ADMIN_GITHUB_LOGINS`. It never demotes: roles
 * given or taken in the admin page stay.
 */
export const onSignIn = internalMutation({
  args: { method: vMethod, userId: v.id("users") },
  returns: v.null(),
  handler: async (ctx, { method, userId }) => {
    const p = method.profile;
    await ctx.db.patch(userId, {
      login: p.login,
      loginLower: p.login.toLowerCase(),
      name: p.name ?? null,
      avatarUrl: p.avatarUrl ?? null,
      searchText: userSearchText(p.login, p.name ?? null),
      ...(isListedAdmin(p.login) ? { role: "admin" as const } : {}),
    });
    return null;
  },
});

const vViewer = v.object({
  ...vPublicUser.fields,
  role: vRole,
  suspended: v.boolean(),
});

/** The signed-in user, with what they may do. */
export const viewer = query({
  args: {},
  returns: v.union(vViewer, v.null()),
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) return null;
    const user = await ctx.db.get(userId);
    if (user === null) return null;
    return { ...toPublicUser(user), role: roleOf(user), suspended: !!user.suspendedAt };
  },
});

/** A profile page's header: the person, their counts, and how they relate to the viewer. */
export const profile = query({
  args: { login: v.string() },
  returns: v.union(
    v.object({
      user: vPublicUser,
      followerCount: v.number(),
      followingCount: v.number(),
      /** Public collections (up to 100); 0 when blocked or suspended. */
      collectionCount: v.number(),
      bio: v.union(v.string(), v.null()),
      website: v.union(v.string(), v.null()),
      /** Whether their Likes tab is public. Others see the tab only then. */
      likesPublic: v.boolean(),
      /** Whether the profile shows their top GitHub languages. */
      showLanguages: v.boolean(),
      /** The pinned post, when the viewer can see it. */
      pinned: v.union(vPostView, v.null()),
      viewerFollows: v.boolean(),
      followsViewer: v.boolean(),
      isViewer: v.boolean(),
      /** The viewer blocks them: the page shows "You blocked @x" instead of posts. */
      viewerBlocks: v.boolean(),
      /** They block the viewer. */
      blocksViewer: v.boolean(),
      viewerMutes: v.boolean(),
    }),
    v.null(),
  ),
  handler: async (ctx, { login }) => {
    const user =
      (await ctx.db
        .query("users")
        .withIndex("by_login", (q) => q.eq("login", login))
        .first()) ??
      (await ctx.db
        .query("users")
        .withIndex("by_login_lower", (q) => q.eq("loginLower", login.toLowerCase()))
        .first());
    if (user === null) return null;
    const viewerId = await getAuthUserId(ctx);
    const pair = async (followerId: typeof user._id, followeeId: typeof user._id) =>
      (await ctx.db
        .query("follows")
        .withIndex("by_pair", (q) => q.eq("followerId", followerId).eq("followeeId", followeeId))
        .unique()) !== null;
    const isViewer = viewerId === user._id;
    const other = viewerId !== null && !isViewer ? viewerId : null;
    const blockRow = async (blockerId: typeof user._id, blockedId: typeof user._id) =>
      (await ctx.db
        .query("blocks")
        .withIndex("by_pair", (q) => q.eq("blockerId", blockerId).eq("blockedId", blockedId))
        .unique()) !== null;
    const viewerBlocks = other !== null && (await blockRow(other, user._id));
    const blocksViewer = other !== null && (await blockRow(user._id, other));
    const hideCollections = !isViewer && (viewerBlocks || blocksViewer || !!user.suspendedAt);
    return {
      user: toPublicUser(user),
      followerCount: user.followerCount ?? 0,
      followingCount: user.followingCount ?? 0,
      collectionCount: hideCollections ? 0 : await listedCount(ctx, user._id),
      bio: user.bio ?? null,
      website: user.website ?? null,
      likesPublic: user.likesPublic === true,
      showLanguages: user.showLanguages !== false,
      pinned: await pinnedView(ctx, viewerId, user),
      viewerFollows: viewerId !== null && !isViewer && (await pair(viewerId, user._id)),
      followsViewer: viewerId !== null && !isViewer && (await pair(user._id, viewerId)),
      isViewer,
      viewerBlocks,
      blocksViewer,
      viewerMutes: other !== null && (await hasMute(ctx, other, "user", user._id)),
    };
  },
});

/**
 * Whether a GitHub account is on OpenHub, for its owner page (F53): who they
 * are here and whether the viewer follows them. Null for an account that
 * hasn't joined or is suspended. `followable` is false for the viewer
 * themself and when either has blocked the other.
 */
export const member = query({
  args: { login: v.string() },
  returns: v.union(
    v.object({
      userId: v.id("users"),
      login: v.string(),
      viewerFollows: v.boolean(),
      followable: v.boolean(),
    }),
    v.null(),
  ),
  handler: async (ctx, { login }) => {
    const user = await ctx.db
      .query("users")
      .withIndex("by_login_lower", (q) => q.eq("loginLower", login.toLowerCase()))
      .first();
    if (user === null || user.suspendedAt) return null;
    const viewerId = await getAuthUserId(ctx);
    if (viewerId === null || viewerId === user._id) {
      return { userId: user._id, login: user.login, viewerFollows: false, followable: viewerId === null };
    }
    const blocked = async (blockerId: Id<"users">, blockedId: Id<"users">) =>
      (await ctx.db
        .query("blocks")
        .withIndex("by_pair", (q) => q.eq("blockerId", blockerId).eq("blockedId", blockedId))
        .unique()) !== null;
    const follows = await ctx.db
      .query("follows")
      .withIndex("by_pair", (q) => q.eq("followerId", viewerId).eq("followeeId", user._id))
      .unique();
    return {
      userId: user._id,
      login: user.login,
      viewerFollows: follows !== null,
      followable: !(await blocked(viewerId, user._id)) && !(await blocked(user._id, viewerId)),
    };
  },
});

/** Of up to 100 GitHub logins, the ones on OpenHub (not suspended), in lower case, for owner pages' People (F53). */
export const joined = query({
  args: { logins: v.array(v.string()) },
  returns: v.array(v.string()),
  handler: async (ctx, { logins }) => {
    const out: string[] = [];
    for (const login of logins.slice(0, 100)) {
      const user = await ctx.db
        .query("users")
        .withIndex("by_login_lower", (q) => q.eq("loginLower", login.toLowerCase()))
        .first();
      if (user && !user.suspendedAt) out.push(user.login.toLowerCase());
    }
    return out;
  },
});

async function pinnedView(ctx: QueryCtx, viewerId: Id<"users"> | null, user: Doc<"users">) {
  if (!user.pinnedPostId) return null;
  const post = await ctx.db.get(user.pinnedPostId);
  if (post === null || post.removedAt || post.heldAt || post.authorId !== user._id) return null;
  const [view] = await toVisibleViews(ctx, viewerId, [post], { tombstones: false });
  return view ?? null;
}

/**
 * Your bio and website, whether your likes are public, whether your
 * profile shows your top languages, and whether people who follow you on
 * GitHub can find you here (F55). Empty texts clear them.
 */
export const updateProfile = mutation({
  args: {
    bio: v.union(v.string(), v.null()),
    website: v.union(v.string(), v.null()),
    /** Left out, a setting stays as it is. */
    likesPublic: v.optional(v.boolean()),
    showLanguages: v.optional(v.boolean()),
    githubFindable: v.optional(v.boolean()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const user = await requireWriter(ctx, "edit your profile");
    const bio = args.bio?.trim().replace(/\s*\n\s*/g, " ") ?? "";
    if (bio.length > MAX_BIO) throw new ConvexError(`Keep your bio to ${MAX_BIO} characters.`);
    const typed = args.website?.trim() ?? "";
    const website = typed ? normalizeWebsite(typed) : null;
    if (typed && website === null) throw new ConvexError("That website isn't a valid link.");
    await ctx.db.patch(user._id, {
      bio: bio || null,
      website,
      ...(args.likesPublic === undefined ? {} : { likesPublic: args.likesPublic }),
      ...(args.showLanguages === undefined ? {} : { showLanguages: args.showLanguages }),
      ...(args.githubFindable === undefined ? {} : { githubFindable: args.githubFindable }),
    });
    return null;
  },
});

/** Pins one of your own top-level posts to your profile, or unpins (`null`). */
export const pin = mutation({
  args: { postId: v.union(v.id("posts"), v.null()) },
  returns: v.null(),
  handler: async (ctx, { postId }) => {
    const user = await requireWriter(ctx, "pin posts");
    if (postId !== null) {
      const post = await ctx.db.get(postId);
      if (post === null || post.authorId !== user._id || post.removedAt || post.heldAt) {
        throw new ConvexError("You can pin only your own posts.");
      }
      if (post.isReply) throw new ConvexError("Replies can't be pinned.");
    }
    await ctx.db.patch(user._id, { pinnedPostId: postId });
    return null;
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

/** The alerts the viewer turned off in Settings; null when signed out. */
export const alerts = query({
  args: {},
  returns: v.union(v.object({ off: v.array(vAlertKind) }), v.null()),
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) return null;
    const user = await ctx.db.get(userId);
    return user ? { off: user.alertsOff ?? [] } : null;
  },
});

/** Turns one kind of alert on or off. */
export const setAlert = mutation({
  args: { kind: vAlertKind, on: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { kind, on }) => {
    const user = await requireUser(ctx, "change your alerts");
    const off = (user.alertsOff ?? []).filter((k) => k !== kind);
    await ctx.db.patch(user._id, { alertsOff: on ? off : [...off, kind] });
    return null;
  },
});
