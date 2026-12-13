import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

/**
 * A pinned, immutable copy of the code a post discusses. `code` is the exact
 * text of lines `startLine..endLine` of `path` at `commitSha`, fetched by the
 * server from GitHub when the post was published — never supplied by the
 * client. Only public repositories can be referenced.
 */
export const vSource = v.object({
  provider: v.literal("github"),
  owner: v.string(),
  repo: v.string(),
  commitSha: v.string(),
  /** The branch or tag the author was reading, for display only. */
  ref: v.union(v.string(), v.null()),
  path: v.string(),
  startLine: v.number(),
  endLine: v.number(),
  language: v.string(),
  code: v.string(),
  license: v.union(v.string(), v.null()),
});

export default defineSchema({
  users: defineTable({
    githubId: v.string(),
    login: v.string(),
    name: v.union(v.string(), v.null()),
    avatarUrl: v.union(v.string(), v.null()),
  })
    .index("by_githubId", ["githubId"])
    .index("by_login", ["login"]),

  posts: defineTable({
    authorId: v.id("users"),
    body: v.string(),
    source: v.union(vSource, v.null()),
    /** `github:owner/repo`, lowercased, for the per-repository discussion list. */
    repoKey: v.union(v.string(), v.null()),
    likeCount: v.number(),
    commentCount: v.number(),
  })
    .index("by_author", ["authorId"])
    .index("by_repo", ["repoKey"]),

  likes: defineTable({
    postId: v.id("posts"),
    userId: v.id("users"),
  })
    .index("by_post_user", ["postId", "userId"])
    .index("by_user", ["userId"]),

  comments: defineTable({
    postId: v.id("posts"),
    authorId: v.id("users"),
    body: v.string(),
  }).index("by_post", ["postId"]),
});
