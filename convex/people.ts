import { getAuthUserId } from "@convex-dev/auth/server";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { query, type QueryCtx } from "./_generated/server";
import { mutation } from "./functions";
import { requireUser } from "./guards";
import { toPublicUser, vPublicUser } from "./model";
import { ViewerRules } from "./visibility";
import { parseTag } from "../lib/source";

/*
 * "Who to read": people to follow, computed on read from a few bounded,
 * indexed reads, so it is always current with follows, blocks and mutes.
 */

/** Why someone is suggested. Weights add up across reasons. */
export type SuggestionReason =
  | { kind: "maintains"; repo: string }
  | { kind: "postsAbout"; repo: string }
  | { kind: "postsAboutTag"; tag: string }
  | { kind: "replied" }
  | { kind: "reacted" };

export const SUGGESTION_WEIGHTS: Record<SuggestionReason["kind"], number> = {
  maintains: 3,
  replied: 2,
  postsAbout: 1,
  postsAboutTag: 1,
  reacted: 1,
};
/** Which reason a row names first. */
const SHOWN_ORDER: SuggestionReason["kind"][] = ["maintains", "postsAbout", "postsAboutTag", "replied", "reacted"];

export type Candidate<Id> = { id: Id; reasons: SuggestionReason[]; followerCount: number };

/** Highest weighted count of reasons first; ties to the more followed. Pure, for tests. */
export function rankCandidates<Id>(candidates: Candidate<Id>[]): Candidate<Id>[] {
  const weight = (c: Candidate<Id>) => c.reasons.reduce((sum, r) => sum + SUGGESTION_WEIGHTS[r.kind], 0);
  return [...candidates].sort((a, b) => weight(b) - weight(a) || b.followerCount - a.followerCount);
}

/** The one line a suggestion shows. */
export function reasonText(reasons: SuggestionReason[]): string {
  const first = [...reasons].sort((a, b) => SHOWN_ORDER.indexOf(a.kind) - SHOWN_ORDER.indexOf(b.kind))[0];
  if (!first) return "";
  switch (first.kind) {
    case "maintains":
      return `Maintains ${first.repo}`;
    case "postsAbout":
      return `Posts about ${first.repo}`;
    case "postsAboutTag":
      return `Posts about ${parseTag(first.tag)?.name ?? first.tag}`;
    case "replied":
      return "You reply to them";
    case "reacted":
      return "You react to their posts";
  }
}

const REPOS = 50;
const SOURCES = 10;
const POSTS_EACH = 20;
const REACTIONS = 200;
const REPLIES = 50;
/** At most this many candidates are checked against follows, blocks and mutes. */
const CHECKS = 100;
const MAX_LIMIT = 10;

async function userByLogin(ctx: QueryCtx, login: string) {
  return await ctx.db
    .query("users")
    .withIndex("by_login_lower", (q) => q.eq("loginLower", login.toLowerCase()))
    .first();
}

const vSuggestion = v.object({
  user: vPublicUser,
  followerCount: v.number(),
  /** One line on why, such as "Posts about vercel/ms". */
  reason: v.string(),
});

/** People the viewer might follow, with a reason each. Empty signed out. */
export const suggested = query({
  args: { limit: v.number() },
  returns: v.array(vSuggestion),
  handler: async (ctx, { limit }) => {
    const viewerId = await getAuthUserId(ctx);
    if (viewerId === null) return [];
    const take = Math.max(1, Math.min(MAX_LIMIT, Math.floor(limit)));
    const reasons = new Map<Id<"users">, SuggestionReason[]>();
    const add = (id: Id<"users">, reason: SuggestionReason) => {
      if (id === viewerId) return;
      const list = reasons.get(id) ?? [];
      // One reason of each kind and subject per person.
      if (!list.some((r) => JSON.stringify(r) === JSON.stringify(reason))) list.push(reason);
      reasons.set(id, list);
    };

    // Maintainers of the repositories you follow, and who posts about them.
    const repoFollows = await ctx.db
      .query("repoFollows")
      .withIndex("by_user", (q) => q.eq("userId", viewerId))
      .order("desc")
      .take(REPOS);
    for (const [i, f] of repoFollows.entries()) {
      const stats = await ctx.db
        .query("repoStats")
        .withIndex("by_repo", (q) => q.eq("repoKey", f.repoKey))
        .unique();
      if (stats === null) continue;
      const name = `${stats.owner}/${stats.repo}`;
      const maintainer = await userByLogin(ctx, stats.owner);
      if (maintainer) add(maintainer._id, { kind: "maintains", repo: name });
      if (i >= SOURCES) continue;
      const posts = await ctx.db
        .query("posts")
        .withIndex("by_repo_kind", (q) => q.eq("repoKey", f.repoKey).lte("isReply", false))
        .order("desc")
        .take(POSTS_EACH);
      for (const p of posts) if (!p.removedAt && !p.heldAt) add(p.authorId, { kind: "postsAbout", repo: name });
    }

    // Who posts about the topics and languages you follow.
    const tagFollows = await ctx.db
      .query("tagFollows")
      .withIndex("by_user", (q) => q.eq("userId", viewerId))
      .order("desc")
      .take(SOURCES);
    for (const f of tagFollows) {
      const rows = await ctx.db
        .query("postTags")
        .withIndex("by_tag", (q) => q.eq("tag", f.tag))
        .order("desc")
        .take(POSTS_EACH);
      for (const row of rows) {
        const p = await ctx.db.get(row.postId);
        if (p && !p.removedAt && !p.heldAt) add(p.authorId, { kind: "postsAboutTag", tag: f.tag });
      }
    }

    // People whose posts you react to or reply to.
    const reactions = await ctx.db
      .query("reactions")
      .withIndex("by_user", (q) => q.eq("userId", viewerId))
      .order("desc")
      .take(REACTIONS);
    for (const r of reactions) {
      const p = await ctx.db.get(r.postId);
      if (p) add(p.authorId, { kind: "reacted" });
    }
    const replies = await ctx.db
      .query("posts")
      .withIndex("by_author_kind", (q) => q.eq("authorId", viewerId).eq("isReply", true))
      .order("desc")
      .take(REPLIES);
    for (const r of replies) {
      const parent = r.replyToId ? await ctx.db.get(r.replyToId) : null;
      if (parent) add(parent.authorId, { kind: "replied" });
    }

    // Rank, then keep the first who pass the viewer's rules.
    const rules = new ViewerRules(ctx, viewerId);
    const candidates: Candidate<Id<"users">>[] = [];
    for (const [id, rs] of reasons) {
      const user = await rules.user(id);
      if (user && !user.suspendedAt) candidates.push({ id, reasons: rs, followerCount: user.followerCount ?? 0 });
    }
    const out: { user: Doc<"users">; reasons: SuggestionReason[] }[] = [];
    for (const c of rankCandidates(candidates).slice(0, CHECKS)) {
      if (out.length >= take) break;
      const follows = await ctx.db
        .query("follows")
        .withIndex("by_pair", (q) => q.eq("followerId", viewerId).eq("followeeId", c.id))
        .unique();
      if (follows) continue;
      const dismissed = await ctx.db
        .query("suggestionDismissals")
        .withIndex("by_pair", (q) => q.eq("userId", viewerId).eq("targetId", c.id))
        .unique();
      if (dismissed) continue;
      if ((await rules.blocked(c.id)) || (await rules.mutedUser(c.id))) continue;
      out.push({ user: (await rules.user(c.id))!, reasons: c.reasons });
    }
    return out.map(({ user, reasons: rs }) => ({
      user: toPublicUser(user),
      followerCount: user.followerCount ?? 0,
      reason: reasonText(rs),
    }));
  },
});

/** Leaves someone out of your suggestions from now on. */
export const dismiss = mutation({
  args: { userId: v.id("users") },
  returns: v.null(),
  handler: async (ctx, { userId }) => {
    const me = await requireUser(ctx, "change your suggestions");
    const existing = await ctx.db
      .query("suggestionDismissals")
      .withIndex("by_pair", (q) => q.eq("userId", me._id).eq("targetId", userId))
      .unique();
    if (existing === null) await ctx.db.insert("suggestionDismissals", { userId: me._id, targetId: userId });
    return null;
  },
});
