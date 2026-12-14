import { getAuthUserId } from "@convex-dev/auth/server";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { query, type QueryCtx } from "./_generated/server";
import { vRepoRole } from "./schema";
import { canSeeCollection, ViewerRules } from "./visibility";
import { cleanMentionQuery, matchesMention, MENTION_SUGGESTIONS } from "../lib/mentions";
import { extractMentions } from "../lib/source";

/** Replies read for a thread's people: the newest ones. */
const THREAD_REPLIES = 100;
/** A collection's items read for its people. */
const COLLECTION_ITEMS = 100;
/** A tour repository's people with a role (F47) read. */
const TOUR_ROLES = 30;
/** People search results read before following and blocks narrow them. */
const SEARCH = 20;

const vGroup = v.union(v.literal("thread"), v.literal("following"), v.literal("other"));
export type MentionGroup = "thread" | "following" | "other";

const vSuggestion = v.object({
  login: v.string(),
  name: v.union(v.string(), v.null()),
  avatarUrl: v.union(v.string(), v.null()),
  group: vGroup,
  /** Their role in the repository the conversation is about (F47), if any. */
  role: v.union(v.object({ role: vRepoRole, repo: v.string() }), v.null()),
});

function repoName(repoKey: string): string {
  return repoKey.replace(/^github:/, "");
}

/** Collects people in order: each once, never the viewer, nobody suspended or blocked either way. */
class Picks {
  private seen = new Set<Id<"users">>();
  readonly out: (typeof vSuggestion.type)[] = [];

  constructor(
    private rules: ViewerRules,
    private q: string,
    private repoKey: string | null,
  ) {
    if (rules.viewerId) this.seen.add(rules.viewerId);
  }

  get full(): boolean {
    return this.out.length >= MENTION_SUGGESTIONS;
  }

  async add(userId: Id<"users">, group: MentionGroup): Promise<void> {
    if (this.full || this.seen.has(userId)) return;
    this.seen.add(userId);
    const user = await this.rules.user(userId);
    if (user === null || user.suspendedAt || !matchesMention(this.q, user.login, user.name)) return;
    if (await this.rules.blocked(userId)) return;
    const role = this.repoKey ? await this.rules.role(this.repoKey, userId) : null;
    this.out.push({
      login: user.login,
      name: user.name,
      avatarUrl: user.avatarUrl,
      group,
      role: role ? { role, repo: repoName(this.repoKey!) } : null,
    });
  }

  async addLogins(logins: string[], group: MentionGroup, ctx: QueryCtx): Promise<void> {
    for (const login of logins) {
      const user = await ctx.db
        .query("users")
        .withIndex("by_login_lower", (q) => q.eq("loginLower", login))
        .first();
      if (user) await this.add(user._id, group);
    }
  }
}

/** A post the viewer may see whole: not removed, and not held unless theirs. */
async function visiblePost(ctx: QueryCtx, rules: ViewerRules, id: Id<"posts"> | null): Promise<Doc<"posts"> | null> {
  if (id === null) return null;
  const post = await ctx.db.get(id);
  if (post === null || post.removedAt || !(await rules.canSee(post))) return null;
  return post;
}

/** A reply's conversation: who it answers, who started it, who they quoted, who they named, then recent repliers. */
async function threadPeople(ctx: QueryCtx, rules: ViewerRules, picks: Picks, parent: Doc<"posts">): Promise<void> {
  await picks.add(parent.authorId, "thread");
  const root = await visiblePost(ctx, rules, parent.rootId ?? null);
  if (root) await picks.add(root.authorId, "thread");
  const quoted = await visiblePost(ctx, rules, parent.quoteOfId ?? null);
  if (quoted) await picks.add(quoted.authorId, "thread");
  await picks.addLogins(extractMentions(parent.body), "thread", ctx);
  const rootId = parent.rootId ?? parent._id;
  const replies = await ctx.db
    .query("posts")
    .withIndex("by_root", (q) => q.eq("rootId", rootId))
    .order("desc")
    .take(THREAD_REPLIES);
  for (const reply of replies) {
    if (picks.full) return;
    if (reply.removedAt || reply.heldAt || !(await rules.canSee(reply))) continue;
    await picks.add(reply.authorId, "thread");
  }
}

/** A collection's people: for a tour, its repository's maintainers on OpenHub; then whoever wrote the posts it holds. */
async function collectionPeople(ctx: QueryCtx, rules: ViewerRules, picks: Picks, c: Doc<"collections">) {
  const repoKey = c.isTour ? (c.tourRepo?.repoKey ?? null) : null;
  if (repoKey) {
    const roles = await ctx.db
      .query("repoRoles")
      .withIndex("by_pair", (q) => q.eq("repoKey", repoKey))
      .take(TOUR_ROLES);
    for (const r of roles) if (r.role === "owner" || r.role === "member") await picks.add(r.userId, "thread");
  }
  const items = await ctx.db
    .query("collectionItems")
    .withIndex("by_collection_position", (q) => q.eq("collectionId", c._id))
    .take(COLLECTION_ITEMS);
  for (const item of items) {
    if (picks.full) return;
    if (item.item.kind !== "post") continue;
    const post = await visiblePost(ctx, rules, item.item.id);
    if (post) await picks.add(post.authorId, "thread");
  }
}

/**
 * People to tag for `@q` (F54), at most eight. The conversation comes
 * first, worked out here from what is being written about (the post
 * replied to or quoted, or a collection), never from a list the browser
 * sends; then people the viewer follows; then anyone. Only OpenHub
 * members, never the viewer, nobody suspended, and no block either way.
 */
export const suggest = query({
  args: {
    q: v.string(),
    replyToId: v.union(v.id("posts"), v.null()),
    quoteOfId: v.union(v.id("posts"), v.null()),
    collectionId: v.union(v.id("collections"), v.null()),
  },
  returns: v.array(vSuggestion),
  handler: async (ctx, args) => {
    const viewerId = await getAuthUserId(ctx);
    const q = cleanMentionQuery(args.q);
    if (viewerId === null || q === null) return [];
    const rules = new ViewerRules(ctx, viewerId);

    const parent = await visiblePost(ctx, rules, args.replyToId);
    const quoted = parent ? null : await visiblePost(ctx, rules, args.quoteOfId);
    const collection = args.collectionId ? await ctx.db.get(args.collectionId) : null;
    const seeCollection = collection !== null && (await canSeeCollection(ctx, viewerId, collection));
    const about = parent ?? quoted;
    const repoKey =
      about?.repoKey ?? (seeCollection && collection.isTour ? (collection.tourRepo?.repoKey ?? null) : null);
    const picks = new Picks(rules, q, repoKey);

    if (parent) await threadPeople(ctx, rules, picks, parent);
    else if (quoted) {
      await picks.add(quoted.authorId, "thread");
      await picks.addLogins(extractMentions(quoted.body), "thread", ctx);
    } else if (seeCollection) await collectionPeople(ctx, rules, picks, collection);

    if (!q) {
      // Nothing typed yet: the conversation, else the people followed most recently.
      if (picks.out.length === 0) {
        const follows = await ctx.db
          .query("follows")
          .withIndex("by_follower", (f) => f.eq("followerId", viewerId))
          .order("desc")
          .take(MENTION_SUGGESTIONS);
        for (const f of follows) await picks.add(f.followeeId, "following");
      }
      return picks.out;
    }

    const found = await ctx.db
      .query("users")
      .withSearchIndex("search_text", (s) => s.search("searchText", q))
      .take(SEARCH);
    const followed: Id<"users">[] = [];
    const others: Id<"users">[] = [];
    for (const user of found) {
      const follow = await ctx.db
        .query("follows")
        .withIndex("by_pair", (f) => f.eq("followerId", viewerId).eq("followeeId", user._id))
        .unique();
      (follow ? followed : others).push(user._id);
    }
    for (const id of followed) await picks.add(id, "following");
    for (const id of others) await picks.add(id, "other");
    return picks.out;
  },
});
