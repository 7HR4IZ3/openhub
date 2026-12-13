import { ConvexError, v, type Infer } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import type { QueryCtx } from "./_generated/server";
import { vSource } from "./schema";

export const MAX_POST_CHARS = 4000;
export const MAX_COMMENT_CHARS = 2000;

export const vPublicUser = v.object({
  _id: v.id("users"),
  login: v.string(),
  name: v.union(v.string(), v.null()),
  avatarUrl: v.union(v.string(), v.null()),
  joinedAt: v.number(),
});
export type PublicUser = Infer<typeof vPublicUser>;

export function toPublicUser(user: Doc<"users">): PublicUser {
  return {
    _id: user._id,
    login: user.login,
    name: user.name,
    avatarUrl: user.avatarUrl,
    joinedAt: user._creationTime,
  };
}

export const vPostView = v.object({
  _id: v.id("posts"),
  _creationTime: v.number(),
  body: v.string(),
  source: v.union(vSource, v.null()),
  likeCount: v.number(),
  commentCount: v.number(),
  author: v.union(vPublicUser, v.null()),
  viewerHasLiked: v.boolean(),
  viewerIsAuthor: v.boolean(),
});
export type PostView = Infer<typeof vPostView>;

export async function toPostView(
  ctx: QueryCtx,
  post: Doc<"posts">,
  viewerId: Id<"users"> | null,
): Promise<PostView> {
  const author = await ctx.db.get(post.authorId);
  const liked =
    viewerId === null
      ? null
      : await ctx.db
          .query("likes")
          .withIndex("by_post_user", (q) => q.eq("postId", post._id).eq("userId", viewerId))
          .unique();
  return {
    _id: post._id,
    _creationTime: post._creationTime,
    body: post.body,
    source: post.source,
    likeCount: post.likeCount,
    commentCount: post.commentCount,
    author: author ? toPublicUser(author) : null,
    viewerHasLiked: liked !== null,
    viewerIsAuthor: viewerId === post.authorId,
  };
}

/** Trims and validates user-written text. Throws a readable error. */
export function cleanText(text: string, max: number, label: string): string {
  const trimmed = text.trim();
  if (trimmed.length === 0) throw new ConvexError(`${label} can't be empty.`);
  if (trimmed.length > max) throw new ConvexError(`${label} is longer than ${max} characters.`);
  return trimmed;
}
