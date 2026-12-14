import { getAuthUserId } from "@convex-dev/auth/server";
import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { action, internalAction, internalQuery, query, type ActionCtx, type QueryCtx } from "./_generated/server";
import { internalMutation, mutation } from "./functions";
import { githubApi, type UserToken } from "./github";
import { userToken } from "./githubTokens";
import { requireUser, requireWriter } from "./guards";
import { enforceLimit } from "./limits";
import { toPublicUser, vPublicUser } from "./model";
import { alertOff, notify } from "./notify";
import { blockedPair, ViewerRules } from "./visibility";
import {
  canScan,
  githubAccountIds,
  GITHUB_PAGE,
  MAX_FOLLOW_ALL,
  MAX_KEPT,
  MAX_STAR_REPOS,
  NETWORK_PAGES,
  networkPageUrl,
  STAR_PAGES,
  starredNames,
  starredPageUrl,
} from "../lib/github-network";
import { repoKey } from "../lib/source";

/*
 * Bring your GitHub network (F55, 8.1). At sign-up OpenHub reads who the
 * newcomer follows on GitHub and who follows them, and matches both against
 * members by GitHub id. The first become a list on the home feed to follow
 * in one go; the second are told the newcomer joined. Nothing is followed
 * until the person chooses, and `users.githubFindable` lets anyone stay out
 * of both. The same read keeps the repositories they starred (8.2), which
 * rank higher in For you and, when discussed here, are offered to follow.
 */

async function importRow(ctx: QueryCtx, userId: Id<"users">): Promise<Doc<"githubImports"> | null> {
  return await ctx.db
    .query("githubImports")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .unique();
}

async function byGithubId(ctx: QueryCtx, githubId: string): Promise<Doc<"users"> | null> {
  return await ctx.db
    .query("users")
    .withIndex("by_githubId", (q) => q.eq("githubId", githubId))
    .first();
}

/** Whether someone can be found through GitHub: active and not opted out. */
function findable(user: Doc<"users"> | null): user is Doc<"users"> {
  return user !== null && !user.suspendedAt && user.githubFindable !== false;
}

/**
 * Reads up to `NETWORK_PAGES` pages of a list, stopping at a short page.
 * Null when GitHub doesn't answer the first page (an unknown login, or no
 * requests left); a later page that fails keeps what came before.
 */
async function readList(
  login: string,
  list: "following" | "followers",
  token: UserToken | null,
): Promise<string[] | null> {
  const ids: string[] = [];
  for (let page = 1; page <= NETWORK_PAGES; page++) {
    let res: Response;
    try {
      res = await githubApi(networkPageUrl(login, list, page), token);
    } catch {
      return page === 1 ? null : ids;
    }
    if (!res.ok) return page === 1 ? null : ids;
    const body: unknown = await res.json();
    ids.push(...githubAccountIds(body));
    if (!Array.isArray(body) || body.length < GITHUB_PAGE) break;
  }
  return [...new Set(ids)];
}

/** Up to `STAR_PAGES` pages of someone's public stars; empty when GitHub doesn't answer. */
async function readStars(login: string, token: UserToken | null): Promise<string[]> {
  const names: string[] = [];
  for (let page = 1; page <= STAR_PAGES; page++) {
    let res: Response;
    try {
      res = await githubApi(starredPageUrl(login, page), token);
    } catch {
      break;
    }
    if (!res.ok) break;
    const body: unknown = await res.json();
    names.push(...starredNames(body));
    if (!Array.isArray(body) || body.length < GITHUB_PAGE) break;
  }
  return [...new Set(names)];
}

/** Reads the person's GitHub network and stars, and records them. Null when GitHub didn't answer. */
async function importNetwork(
  ctx: ActionCtx,
  userId: Id<"users">,
  login: string,
  announce: boolean,
): Promise<{ matched: number; announced: number } | null> {
  const token = await userToken(ctx, userId);
  const following = await readList(login, "following", token);
  if (following === null) return null;
  const followers = announce ? ((await readList(login, "followers", token)) ?? []) : [];
  const starred = await readStars(login, token);
  return await ctx.runMutation(internal.network.record, { userId, following, followers, starred, announce });
}

// ------------------------------------------------------------------ internal

/** Who a scan is for, and when their last one ran. */
export const subject = internalQuery({
  args: { userId: v.id("users") },
  returns: v.union(v.object({ login: v.string(), checkedAt: v.union(v.number(), v.null()) }), v.null()),
  handler: async (ctx, { userId }) => {
    const user = await ctx.db.get(userId);
    if (user === null) return null;
    return { login: user.login, checkedAt: (await importRow(ctx, userId))?.checkedAt ?? null };
  },
});

/** Scheduled by `users.createUser`: reads the newcomer's network and announces them. */
export const onJoin = internalAction({
  args: { userId: v.id("users") },
  returns: v.null(),
  handler: async (ctx, { userId }) => {
    const who = await ctx.runQuery(internal.network.subject, { userId });
    // GitHub not answering only costs the list; the newcomer can look again from the card.
    if (who !== null) await importNetwork(ctx, userId, who.login, true);
    return null;
  },
});

/**
 * Matches GitHub account ids to members. Keeps the members `userId` follows
 * there (at most `MAX_KEPT`, everyone matched: who is shown is decided on
 * read), and with `announce` tells the members who follow them that they
 * joined, unless they opted out of being found.
 */
export const record = internalMutation({
  args: {
    userId: v.id("users"),
    following: v.array(v.string()),
    followers: v.array(v.string()),
    /** Public repositories they starred, as `owner/repo`. Left out, the stored ones stay. */
    starred: v.optional(v.array(v.string())),
    announce: v.boolean(),
  },
  returns: v.object({ matched: v.number(), announced: v.number() }),
  handler: async (ctx, { userId, following, followers, starred, announce }) => {
    const me = await ctx.db.get(userId);
    if (me === null) return { matched: 0, announced: 0 };
    const matched: Id<"users">[] = [];
    for (const githubId of new Set(following)) {
      if (matched.length >= MAX_KEPT) break;
      const user = await byGithubId(ctx, githubId);
      if (user && user._id !== userId) matched.push(user._id);
    }
    const stars = starred === undefined ? {} : { starred: [...new Set(starred)].slice(0, STAR_PAGES * GITHUB_PAGE) };
    const row = await importRow(ctx, userId);
    if (row === null) {
      await ctx.db.insert("githubImports", {
        userId,
        following: matched,
        ...stars,
        checkedAt: Date.now(),
        dismissedAt: null,
      });
    } else {
      await ctx.db.patch(row._id, { following: matched, ...stars, checkedAt: Date.now() });
    }

    let announced = 0;
    if (announce && findable(me)) {
      for (const githubId of new Set(followers)) {
        const user = await byGithubId(ctx, githubId);
        if (user === null || user._id === userId || (await alertOff(ctx, user._id, "joined"))) continue;
        // `notify` skips blocked pairs and people who muted the newcomer.
        await notify(ctx, { userId: user._id, actorId: userId, kind: "joined", postId: null });
        announced += 1;
      }
    }
    return { matched: matched.length, announced };
  },
});

// ------------------------------------------------------------------ public API

const vNetworkPerson = v.object({ user: vPublicUser, followerCount: v.number() });
const vNetworkRepo = v.object({ owner: v.string(), repo: v.string(), followerCount: v.number() });

/**
 * Starred repositories with at least one visible top-level post here that
 * the viewer doesn't follow or mute, in the order GitHub lists stars
 * (newest first), at most `MAX_STAR_REPOS`.
 */
async function discussedStars(ctx: QueryCtx, rules: ViewerRules, starred: string[]) {
  const viewerId = rules.viewerId!;
  const repos = [];
  for (const name of starred) {
    if (repos.length >= MAX_STAR_REPOS) break;
    const [owner, repo] = name.split("/");
    if (!owner || !repo) continue;
    const key = repoKey(owner, repo);
    const followed = await ctx.db
      .query("repoFollows")
      .withIndex("by_pair", (q) => q.eq("userId", viewerId).eq("repoKey", key))
      .unique();
    if (followed || (await rules.mutedRepo(key))) continue;
    const posts = await ctx.db
      .query("posts")
      .withIndex("by_repo_kind", (q) => q.eq("repoKey", key).eq("isReply", false))
      .order("desc")
      .take(5);
    if (!posts.some((p) => !p.removedAt && !p.heldAt)) continue;
    const stats = await ctx.db
      .query("repoStats")
      .withIndex("by_repo", (q) => q.eq("repoKey", key))
      .unique();
    repos.push({ owner: stats?.owner ?? owner, repo: stats?.repo ?? repo, followerCount: stats?.followerCount ?? 0 });
  }
  return repos;
}

/**
 * The home feed's card. Null signed out or once dismissed. Before GitHub
 * was read, `checked` is false and the card offers to look; after, `people`
 * are the members the viewer follows on GitHub and not yet here, without
 * anyone suspended, opted out, blocked either way or muted, and `repos` the
 * starred repositories discussed here that they don't follow yet.
 */
export const card = query({
  args: {},
  returns: v.union(
    v.object({ checked: v.boolean(), people: v.array(vNetworkPerson), repos: v.array(vNetworkRepo) }),
    v.null(),
  ),
  handler: async (ctx) => {
    const viewerId = await getAuthUserId(ctx);
    if (viewerId === null) return null;
    const row = await importRow(ctx, viewerId);
    if (row?.dismissedAt) return null;
    if (row === null || row.checkedAt === null) return { checked: false, people: [], repos: [] };
    const rules = new ViewerRules(ctx, viewerId);
    const people = [];
    for (const id of row.following) {
      if (people.length >= MAX_FOLLOW_ALL) break;
      const user = await rules.user(id);
      if (!findable(user)) continue;
      const follows = await ctx.db
        .query("follows")
        .withIndex("by_pair", (q) => q.eq("followerId", viewerId).eq("followeeId", id))
        .unique();
      if (follows || (await rules.blocked(id)) || (await rules.mutedUser(id))) continue;
      people.push({ user: toPublicUser(user), followerCount: user.followerCount ?? 0 });
    }
    return { checked: true, people, repos: await discussedStars(ctx, rules, row.starred ?? []) };
  },
});

/**
 * "Find people you follow on GitHub", for members who joined before F55 or
 * want a fresh look. Once a day; it doesn't announce them.
 */
export const scan = action({
  args: {},
  returns: v.object({ matched: v.number() }),
  handler: async (ctx): Promise<{ matched: number }> => {
    const userId = await ctx.runQuery(internal.users.currentUserId, {});
    if (userId === null) throw new ConvexError("Sign in to find people you follow on GitHub.");
    const who = await ctx.runQuery(internal.network.subject, { userId });
    if (who === null) throw new ConvexError("Sign in to find people you follow on GitHub.");
    if (!canScan(who.checkedAt, Date.now())) throw new ConvexError("You looked today. Try again tomorrow.");
    const result = await importNetwork(ctx, userId, who.login, false);
    if (result === null) throw new ConvexError("GitHub didn't answer. Try again in a while.");
    return { matched: result.matched };
  },
});

/**
 * Follows the people ticked on the card. Only people on the viewer's own
 * list, at most `MAX_FOLLOW_ALL`, for one follow from the rate limit.
 * Returns how many were followed.
 */
export const followAll = mutation({
  args: { userIds: v.array(v.id("users")) },
  returns: v.number(),
  handler: async (ctx, { userIds }) => {
    const me = await requireWriter(ctx, "follow people");
    if (userIds.length > MAX_FOLLOW_ALL) {
      throw new ConvexError(`You can follow up to ${MAX_FOLLOW_ALL} people at once.`);
    }
    const row = await importRow(ctx, me._id);
    const allowed = new Set(row?.following ?? []);
    const ids = [...new Set(userIds)].filter((id) => allowed.has(id) && id !== me._id);
    if (ids.length === 0) return 0;
    await enforceLimit(ctx, me, "follow");
    let followed = 0;
    for (const id of ids) {
      if (!findable(await ctx.db.get(id))) continue;
      const existing = await ctx.db
        .query("follows")
        .withIndex("by_pair", (q) => q.eq("followerId", me._id).eq("followeeId", id))
        .unique();
      if (existing || (await blockedPair(ctx, me._id, id))) continue;
      await ctx.db.insert("follows", { followerId: me._id, followeeId: id });
      followed += 1;
    }
    return followed;
  },
});

/**
 * Follows the starred repositories ticked on the card: only ones on the
 * viewer's own starred list and already discussed here (so known public),
 * at most `MAX_STAR_REPOS`, for one follow from the rate limit. Returns how
 * many were followed.
 */
export const followRepos = mutation({
  args: { names: v.array(v.string()) },
  returns: v.number(),
  handler: async (ctx, { names }) => {
    const me = await requireWriter(ctx, "follow repositories");
    if (names.length > MAX_STAR_REPOS) {
      throw new ConvexError(`You can follow up to ${MAX_STAR_REPOS} repositories at once.`);
    }
    const row = await importRow(ctx, me._id);
    const starred = new Map<string, string>();
    for (const name of row?.starred ?? []) {
      const [owner, repo] = name.split("/");
      if (owner && repo) starred.set(repoKey(owner, repo), name);
    }
    const keys = [...new Set(names.map((n) => n.split("/")).map(([o, r]) => (o && r ? repoKey(o, r) : "")))].filter(
      (k) => starred.has(k),
    );
    if (keys.length === 0) return 0;
    await enforceLimit(ctx, me, "follow");
    let followed = 0;
    for (const key of keys) {
      const existing = await ctx.db
        .query("repoFollows")
        .withIndex("by_pair", (q) => q.eq("userId", me._id).eq("repoKey", key))
        .unique();
      if (existing) continue;
      const discussed = await ctx.db
        .query("posts")
        .withIndex("by_repo_kind", (q) => q.eq("repoKey", key).eq("isReply", false))
        .first();
      if (discussed === null) continue;
      const stats = await ctx.db
        .query("repoStats")
        .withIndex("by_repo", (q) => q.eq("repoKey", key))
        .unique();
      if (stats === null) {
        const [owner, repo] = starred.get(key)!.split("/");
        // Created at 0: the repoFollows trigger counts the follow below.
        await ctx.db.insert("repoStats", { repoKey: key, owner: owner!, repo: repo!, followerCount: 0 });
      }
      await ctx.db.insert("repoFollows", { userId: me._id, repoKey: key });
      followed += 1;
    }
    return followed;
  },
});

/** Closes the card for good. */
export const dismiss = mutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const me = await requireUser(ctx, "change your home feed");
    const row = await importRow(ctx, me._id);
    if (row === null) {
      await ctx.db.insert("githubImports", { userId: me._id, following: [], checkedAt: null, dismissedAt: Date.now() });
    } else if (row.dismissedAt === null) {
      await ctx.db.patch(row._id, { dismissedAt: Date.now() });
    }
    return null;
  },
});

/** Whether the viewer can be found by people who follow them on GitHub; null signed out. */
export const settings = query({
  args: {},
  returns: v.union(v.object({ findable: v.boolean() }), v.null()),
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    const user = userId === null ? null : await ctx.db.get(userId);
    return user === null ? null : { findable: user.githubFindable !== false };
  },
});
