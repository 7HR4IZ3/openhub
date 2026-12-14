import { defineSchema, defineTable } from "convex/server";
import { v, type Infer } from "convex/values";

/**
 * A pinned, immutable copy of the code a post discusses. `code` is the exact
 * text of lines `startLine..endLine` of `path` at `commitSha`, fetched by the
 * server from GitHub when the post was published — never supplied by the
 * client. Only public repositories can be referenced.
 */
const sourceFields = {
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
};

/** The v2 shape, kept while the `posts` migration moves `source` into `sources`. */
export const vSource = v.object(sourceFields);

/**
 * One piece of code attached to a post: lines fetched from GitHub at a
 * commit. `proposed` makes it a suggested change: the author's replacement
 * for those lines, shown as a diff and labelled as a suggestion.
 */
/** Maintainer badges (F47). */
export const vRepoRole = v.union(v.literal("owner"), v.literal("member"), v.literal("contributor"));

/** A tour's file step: where it is, pinned to a full commit SHA. Its lines are read in the reader, not stored. */
export const vFileStep = v.object({
  provider: v.literal("github"),
  owner: v.string(),
  repo: v.string(),
  commitSha: v.string(),
  /** The branch or tag it was added from, for display. */
  ref: v.union(v.string(), v.null()),
  path: v.string(),
  /** Null for the whole file. */
  startLine: v.union(v.number(), v.null()),
  endLine: v.union(v.number(), v.null()),
});

export const vPostSource = v.object({
  kind: v.literal("lines"),
  ...sourceFields,
  proposed: v.optional(v.string()),
  /**
   * Several ranges of the file (lines 4–7 and 15–19): `startLine`–`endLine`
   * is their span and `code` holds only their lines, one range after another.
   */
  ranges: v.optional(v.array(v.object({ start: v.number(), end: v.number() }))),
});
export type PostSource = Infer<typeof vPostSource>;

/**
 * Your own code in a post (F30): not from a repository, labelled "Not from a
 * repository" wherever it shows. It never makes code references, tags or
 * file stats, and can't be opened in the reader.
 */
export const vOriginal = v.object({
  title: v.union(v.string(), v.null()),
  language: v.string(),
  code: v.string(),
});

/**
 * One file's change in a commit (`baseSha` null) or between two commits,
 * fetched from GitHub by the server: the unified diff `patch` and its counts.
 */
/** An image or video on a post: an upload in Convex storage. */
/** Code coordinates kept until a scheduled post is published (`vSourceRef` in `convex/model.ts`). */
const vScheduledRef = v.object({
  owner: v.string(),
  repo: v.string(),
  commitSha: v.string(),
  ref: v.union(v.string(), v.null()),
  path: v.string(),
  startLine: v.number(),
  endLine: v.number(),
  proposed: v.optional(v.string()),
  ranges: v.optional(v.array(v.object({ start: v.number(), end: v.number() }))),
});

/** A poll kept until a scheduled post is published (`vPollInput` in `convex/model.ts`): `sources` holds each option's code coordinates, or null. */
const vScheduledPoll = v.object({
  options: v.array(v.string()),
  duration: v.number(),
  sources: v.optional(v.array(v.union(vScheduledRef, v.null()))),
});

/** A change kept until a scheduled post is published (`vDiffRef` in `convex/model.ts`). */
const vScheduledDiff = v.object({
  owner: v.string(),
  repo: v.string(),
  baseSha: v.union(v.string(), v.null()),
  headSha: v.string(),
  fork: v.optional(v.union(v.object({ owner: v.string(), repo: v.string() }), v.null())),
  path: v.string(),
  section: v.optional(v.union(v.object({ start: v.number(), end: v.number() }), v.null())),
});

export const vPostImage = v.object({
  storageId: v.id("_storage"),
  /** Set on a video (F9): its length as the browser read it. A post's video is its only attachment. */
  durationMs: v.optional(v.number()),
});
export type PostImage = Infer<typeof vPostImage>;

export const vPostDiff = v.object({
  provider: v.literal("github"),
  owner: v.string(),
  repo: v.string(),
  baseSha: v.union(v.string(), v.null()),
  headSha: v.string(),
  /** When the head commit is in a fork: that repository. */
  fork: v.optional(v.object({ owner: v.string(), repo: v.string() })),
  path: v.string(),
  /** Set when the post shows rows `start`–`end` of the file's diff; `patch` holds only those. */
  section: v.optional(v.object({ start: v.number(), end: v.number() })),
  patch: v.string(),
  additions: v.number(),
  deletions: v.number(),
  license: v.union(v.string(), v.null()),
});
export type PostDiff = Infer<typeof vPostDiff>;

/**
 * A forked snippet's origin, credited to its author: one source of a post,
 * or a snippet in someone's public collection.
 */
export const vForkOf = v.union(
  v.object({ kind: v.literal("post"), id: v.id("posts"), sourceIndex: v.number(), authorId: v.id("users") }),
  v.object({
    kind: v.literal("snippet"),
    id: v.id("snippets"),
    collectionId: v.id("collections"),
    authorId: v.id("users"),
  }),
);
export type ForkOf = Infer<typeof vForkOf>;

export const REACTION_KINDS = ["like", "til", "bug", "clean", "wow"] as const;
/** The reactions people can choose now: love, idea and bug. "clean" and "wow" remain only on older reactions. */
export const OFFERED_REACTIONS: readonly ReactionKind[] = ["like", "til", "bug"];
export type ReactionKind = (typeof REACTION_KINDS)[number];
export const vReactionKind = v.union(
  v.literal("like"),
  v.literal("til"),
  v.literal("bug"),
  v.literal("clean"),
  v.literal("wow"),
);
export const vReactionCounts = v.object({
  like: v.number(),
  til: v.number(),
  bug: v.number(),
  clean: v.number(),
  wow: v.number(),
});
export type ReactionCounts = Infer<typeof vReactionCounts>;

export const vRole = v.union(v.literal("user"), v.literal("moderator"), v.literal("admin"));
export type Role = Infer<typeof vRole>;

export const vNotificationKind = v.union(
  v.literal("reaction"),
  v.literal("reply"),
  v.literal("repost"),
  v.literal("quote"),
  v.literal("follow"),
  v.literal("mention"),
  /** Your reply was accepted as the answer to a question. */
  v.literal("answer"),
  /** Code you saved changed on its branch (F29). From OpenHub, not a person. */
  v.literal("code_changed"),
  /** New posts about a repository you follow, at most one a day per repository (F50). */
  v.literal("watch"),
  /** The weekly digest of what you follow (F50). */
  v.literal("digest"),
  /** Someone you follow on GitHub joined OpenHub (F55). */
  v.literal("joined"),
);
export type NotificationKind = Infer<typeof vNotificationKind>;

/** Alerts from OpenHub itself, each of which can be turned off. */
export const vAlertKind = v.union(
  v.literal("code_changed"),
  v.literal("watch"),
  v.literal("digest"),
  /** Not from OpenHub itself, but optional all the same: someone you follow on GitHub joined. */
  v.literal("joined"),
);
export type AlertKind = Infer<typeof vAlertKind>;

/** What a snippet's daily check found (F29). */
export const vCheckStatus = v.union(
  v.literal("same"),
  v.literal("changed"),
  v.literal("moved"),
  v.literal("deleted"),
  v.literal("unavailable"),
);
export const vCurrentLines = v.object({ startLine: v.number(), endLine: v.number(), code: v.string() });

/** What a report or moderation action is about. */
export const vModTarget = v.union(
  v.object({ kind: v.literal("post"), id: v.id("posts") }),
  v.object({ kind: v.literal("user"), id: v.id("users") }),
  v.object({ kind: v.literal("collection"), id: v.id("collections") }),
);
export type ModTarget = Infer<typeof vModTarget>;

export const vReportReason = v.union(
  v.literal("spam"),
  v.literal("harassment"),
  v.literal("private_code"),
  v.literal("impersonation"),
  v.literal("other"),
);
export type ReportReason = Infer<typeof vReportReason>;

/** How the reports on a target were closed. "approved" releases a held post. */
export const vResolution = v.union(
  v.literal("dismissed"),
  v.literal("removed"),
  v.literal("suspended"),
  v.literal("approved"),
);

export const vModAction = v.union(
  v.literal("dismiss"),
  v.literal("remove"),
  v.literal("restore"),
  v.literal("suspend"),
  v.literal("unsuspend"),
  v.literal("approve"),
);
export type ModAction = Infer<typeof vModAction>;

export const vMuteKind = v.union(v.literal("user"), v.literal("repo"), v.literal("word"));
export type MuteKind = Infer<typeof vMuteKind>;

/** Lines of one of a post's sources that a reply is about (line comments). */
export const vAnchor = v.object({ sourceIndex: v.number(), startLine: v.number(), endLine: v.number() });
export type Anchor = Infer<typeof vAnchor>;
export const vAnchorCount = v.object({
  sourceIndex: v.number(),
  startLine: v.number(),
  endLine: v.number(),
  count: v.number(),
});
export type AnchorCount = Infer<typeof vAnchorCount>;

/** Why a post's content is gone while its row stays for its thread. */
export const vRemovedReason = v.union(v.literal("author"), v.literal("moderator"));

export default defineSchema({
  users: defineTable({
    githubId: v.string(),
    login: v.string(),
    /** `login` lowercased, for @mentions (GitHub logins ignore case). */
    loginLower: v.optional(v.string()),
    name: v.union(v.string(), v.null()),
    avatarUrl: v.union(v.string(), v.null()),
    /** Absent means "user". */
    role: v.optional(vRole),
    /** Set while the account is suspended: it can read but not write. */
    suspendedAt: v.optional(v.union(v.number(), v.null())),
    /** Kept by the follows trigger. Absent means 0. */
    followerCount: v.optional(v.number()),
    followingCount: v.optional(v.number()),
    /** The login and name, for people search. Written at sign-in. */
    searchText: v.optional(v.string()),
    /** Plain text, up to 160 characters. */
    bio: v.optional(v.union(v.string(), v.null())),
    /** An https URL. */
    website: v.optional(v.union(v.string(), v.null())),
    /** One of their own top-level posts, shown first on their profile. */
    pinnedPostId: v.optional(v.union(v.id("posts"), v.null())),
    /** Whether others may see the posts they loved (their Likes tab). Private when unset. */
    likesPublic: v.optional(v.boolean()),
    /** Whether their profile shows their top GitHub languages. Shown when unset. */
    showLanguages: v.optional(v.boolean()),
    /** Alerts turned off in Settings. Every kind is on when unset. */
    alertsOff: v.optional(v.array(vAlertKind)),
    /**
     * Whether people who follow them on GitHub can find them here (F55): in
     * their "people you follow on GitHub" list, and told when they join. On
     * when unset.
     */
    githubFindable: v.optional(v.boolean()),
  })
    .index("by_githubId", ["githubId"])
    .index("by_login", ["login"])
    .index("by_login_lower", ["loginLower"])
    .searchIndex("search_text", { searchField: "searchText" }),

  /**
   * Top-level posts and replies. Fields marked "v3" are optional only until
   * the migrations in `convex/migrations.ts` have run in production; then
   * they become required and the v2 fields are dropped.
   */
  posts: defineTable({
    authorId: v.id("users"),
    body: v.string(),
    /** `github:owner/repo`, lowercased, for the per-repository discussion list. */
    repoKey: v.union(v.string(), v.null()),

    // v3
    isReply: v.optional(v.boolean()),
    replyToId: v.optional(v.union(v.id("posts"), v.null())),
    /** The top-level post of the thread, for replies. */
    rootId: v.optional(v.union(v.id("posts"), v.null())),
    quoteOfId: v.optional(v.union(v.id("posts"), v.null())),
    sources: v.optional(v.array(vPostSource)),
    reactionCounts: v.optional(vReactionCounts),
    reactionTotal: v.optional(v.number()),
    replyCount: v.optional(v.number()),
    repostCount: v.optional(v.number()),
    quoteCount: v.optional(v.number()),
    bookmarkCount: v.optional(v.number()),
    removedAt: v.optional(v.union(v.number(), v.null())),
    removedReason: v.optional(v.union(vRemovedReason, v.null())),
    /**
     * Set while a post waits for a moderator (a new account's post with many
     * links): only its author sees it, and it isn't fanned out until approved.
     */
    heldAt: v.optional(v.union(v.number(), v.null())),
    /** The body, then each source's owner/repo and path, for post search. */
    searchText: v.optional(v.string()),
    /**
     * A thread is a top-level post followed by its author's own replies, each
     * to the one before: those continuations are numbered 1, 2, 3…, and the
     * top-level post keeps how many it has.
     */
    threadIndex: v.optional(v.number()),
    threadCount: v.optional(v.number()),
    /** A top-level post asking a question; absent for an ordinary post. */
    kind: v.optional(v.literal("question")),
    /** On a question: the reply its author accepted as the answer. */
    acceptedReplyId: v.optional(v.union(v.id("posts"), v.null())),
    /** On a reply: the lines of its parent's code it is about. */
    anchor: v.optional(v.union(vAnchor, v.null())),
    /** On a post with code: how many replies are about each range, at most 50 ranges. */
    anchorCounts: v.optional(v.array(vAnchorCount)),
    /** Original time of a reply migrated from a v2 comment. */
    createdAt: v.optional(v.number()),
    /** Set when the author edited the text (within `EDIT_WINDOW_MS`); `edits` keeps the earlier texts, oldest first. */
    editedAt: v.optional(v.number()),
    edits: v.optional(v.array(v.object({ body: v.string(), at: v.number() }))),
    /** A diff post's change. */
    diff: v.optional(vPostDiff),
    /** Your own code (F30), instead of a repository's. */
    original: v.optional(vOriginal),
    /** Up to four images or one video (with `durationMs`), checked when published (`convex/media.ts`). */
    images: v.optional(v.array(vPostImage)),
    /** A poll: its options' vote counts are kept by the `pollVotes` trigger; `closed` is set at `closesAt`. */
    poll: v.optional(
      v.object({
        /** An option can carry an excerpt, fetched with the post's own code and sharing its limits. */
        options: v.array(v.object({ text: v.string(), votes: v.number(), source: v.optional(vPostSource) })),
        total: v.number(),
        closesAt: v.number(),
        closed: v.optional(v.boolean()),
      }),
    ),

    // v2, removed after migration
    source: v.optional(v.union(vSource, v.null())),
    likeCount: v.optional(v.number()),
    commentCount: v.optional(v.number()),
  })
    .index("by_top_level", ["isReply"])
    .index("by_author_kind", ["authorId", "isReply"])
    .index("by_repo_kind", ["repoKey", "isReply"])
    .index("by_reply_to", ["replyToId"])
    .index("by_root", ["rootId"])
    .index("by_quote_of", ["quoteOfId"])
    .index("by_root_thread", ["rootId", "threadIndex"])
    .index("by_repo_post_kind", ["repoKey", "kind"])
    .index("by_anchor", ["replyToId", "anchor.sourceIndex", "anchor.startLine", "anchor.endLine"])
    .searchIndex("search_text", { searchField: "searchText" }),

  /**
   * Where each post quotes code: one row per source, so the reader can mark
   * the lines of a file that posts discuss. Written by the posts trigger.
   */
  codeRefs: defineTable({
    /** `github:owner/repo`, lowercased. */
    repoKey: v.string(),
    path: v.string(),
    commitSha: v.string(),
    startLine: v.number(),
    endLine: v.number(),
    postId: v.id("posts"),
  })
    .index("by_file", ["repoKey", "path"])
    .index("by_post", ["postId"]),

  /**
   * What's trending on OpenHub, the same for everyone. `trending.refresh`
   * replaces every row every 30 minutes; `rank` starts at 0 for each kind.
   */
  trending: defineTable({
    kind: v.union(v.literal("post"), v.literal("repo")),
    rank: v.number(),
    score: v.number(),
    /** On a post row. */
    postId: v.optional(v.id("posts")),
    /** On a repository row: its key and names as posts quote them, and how many posts. */
    repoKey: v.optional(v.string()),
    owner: v.optional(v.string()),
    repo: v.optional(v.string()),
    posts: v.optional(v.number()),
  }).index("by_kind_rank", ["kind", "rank"]),

  /**
   * The repository hub (F39): how many visible posts quote each file, kept
   * by the posts trigger (`convex/repoStats.ts`). A post counts once per
   * file however many ranges it quotes; held and removed posts don't
   * count. A row goes when its count reaches 0.
   */
  fileStats: defineTable({
    repoKey: v.string(),
    path: v.string(),
    posts: v.number(),
  })
    .index("by_file", ["repoKey", "path"])
    .index("by_repo_posts", ["repoKey", "posts"]),

  /** Who posts about a repository: visible posts and replies per person, and the latest. */
  repoPeople: defineTable({
    repoKey: v.string(),
    userId: v.id("users"),
    posts: v.number(),
    lastAt: v.number(),
  })
    .index("by_pair", ["repoKey", "userId"])
    .index("by_repo_posts", ["repoKey", "posts"]),

  /**
   * Readable picks (F40): small public repositories that are good first
   * reads, chosen daily by `picks.refresh` from GitHub searches. A refresh
   * replaces the shown rows; a hidden row (an admin's `picks.hide`) is
   * kept, so the repository stays out until it is shown again.
   */
  readablePicks: defineTable({
    repoKey: v.string(),
    owner: v.string(),
    repo: v.string(),
    ownerAvatar: v.union(v.string(), v.null()),
    /** The language searched for, lowercased (`PICK_LANGUAGES`). */
    language: v.string(),
    description: v.union(v.string(), v.null()),
    stars: v.number(),
    license: v.union(v.string(), v.null()),
    score: v.number(),
    reasons: v.array(v.string()),
    rank: v.number(),
    hidden: v.boolean(),
  })
    .index("by_repo", ["repoKey"])
    .index("by_hidden_rank", ["hidden", "rank"])
    .index("by_hidden_language_rank", ["hidden", "language", "rank"]),

  /**
   * A repository's tags (`t:<topic>`, `l:<language>`), as GitHub last
   * reported them. Saved whenever a post quotes the repository.
   */
  repoTags: defineTable({
    repoKey: v.string(),
    tags: v.array(v.string()),
    fetchedAt: v.number(),
  }).index("by_repo", ["repoKey"]),

  /**
   * A top-level post's tags, from its first repository. Written by the posts
   * trigger; `at` is the post's time, so tag pages list newest first.
   */
  /**
   * A topic's or a language's top posts, active repositories and people
   * (F36), for the busiest tags. `tags.refreshRanks` rewrites a tag's rows
   * every hour; `at` is the refresh's start, so rows of tags that dropped
   * out are pruned. `rank` starts at 0 for each tag and kind.
   */
  tagRanks: defineTable({
    tag: v.string(),
    kind: v.union(v.literal("post"), v.literal("repo"), v.literal("person")),
    rank: v.number(),
    score: v.number(),
    at: v.number(),
    /** On a post row. */
    postId: v.optional(v.id("posts")),
    /** On a repository row: its key and names as posts quote them. */
    repoKey: v.optional(v.string()),
    owner: v.optional(v.string()),
    repo: v.optional(v.string()),
    /** On a person row. */
    userId: v.optional(v.id("users")),
    /** Posts in the window, on repository and person rows. */
    posts: v.optional(v.number()),
  })
    .index("by_tag_kind_rank", ["tag", "kind", "rank"])
    .index("by_at", ["at"]),

  /** People someone dismissed from "Who to read" (`people.suggested`). */
  suggestionDismissals: defineTable({
    userId: v.id("users"),
    targetId: v.id("users"),
  }).index("by_pair", ["userId", "targetId"]),

  /** Topics and languages people follow (`t:<topic>`, `l:<language>`): their posts join Following. */
  tagFollows: defineTable({
    userId: v.id("users"),
    tag: v.string(),
  })
    .index("by_user", ["userId"])
    .index("by_tag", ["tag"])
    .index("by_pair", ["userId", "tag"]),

  /** One row per followed tag, with its follower count, kept by the tagFollows trigger. */
  tagStats: defineTable({
    tag: v.string(),
    followerCount: v.number(),
  }).index("by_tag", ["tag"]),

  postTags: defineTable({
    tag: v.string(),
    postId: v.id("posts"),
    at: v.number(),
  })
    .index("by_tag", ["tag", "at"])
    .index("by_post", ["postId"]),

  /**
   * A person's own GitHub token, used for their own GitHub requests so they
   * get GitHub's per-person limits. Encrypted with `GITHUB_TOKEN_KEY`
   * (`convex/githubTokens.ts`); only tokens without repository scopes are kept.
   */
  githubTokens: defineTable({
    userId: v.id("users"),
    ciphertext: v.string(),
    iv: v.string(),
    /** The scopes GitHub reported for the token, comma-separated. */
    scopes: v.string(),
    updatedAt: v.number(),
  }).index("by_user", ["userId"]),

  /** A pending "connect GitHub" round trip, claimed once by its callback. */
  githubConnects: defineTable({
    userId: v.id("users"),
    stateHash: v.string(),
    codeVerifier: v.string(),
    redirectTo: v.string(),
    expiresAt: v.number(),
  })
    .index("by_state", ["stateHash"])
    .index("by_user", ["userId"]),

  /** One reaction per person per post. */
  /** Write's drafts on the server, newest first, at most `MAX_DRAFTS` per person. Text and coordinates only. */
  drafts: defineTable({
    userId: v.id("users"),
    bodies: v.array(v.string()),
    /** Write's query string: each part's pinned code, and the reply or quote. */
    search: v.string(),
    context: v.string(),
    updatedAt: v.number(),
  }).index("by_user", ["userId", "updatedAt"]),

  /**
   * Posts to publish later. Parts hold text and code coordinates only: the
   * code is fetched when the post is published. A row is deleted once its
   * post is out; a failure stays, with its error, until it is dismissed.
   */
  scheduledPosts: defineTable({
    userId: v.id("users"),
    parts: v.array(
      v.object({
        body: v.string(),
        sources: v.array(vScheduledRef),
        /** A part's change, as coordinates; fetched when it is published. */
        diff: v.optional(vScheduledDiff),
        /** A part's own code (F30), as written. */
        original: v.optional(vOriginal),
        /** A part's poll; the first part's may instead be in `poll` (older rows). */
        poll: v.optional(vScheduledPoll),
      }),
    ),
    quoteOfId: v.union(v.id("posts"), v.null()),
    question: v.boolean(),
    poll: v.union(vScheduledPoll, v.null()),
    runAt: v.number(),
    jobId: v.union(v.id("_scheduled_functions"), v.null()),
    status: v.union(v.literal("pending"), v.literal("failed")),
    error: v.union(v.string(), v.null()),
  })
    .index("by_user", ["userId", "runAt"])
    .index("by_user_status", ["userId", "status"]),

  /**
   * Who uploaded each image, and the post it went on once published. An
   * upload still without a post a day later is deleted by a cron.
   */
  uploads: defineTable({
    userId: v.id("users"),
    storageId: v.id("_storage"),
    createdAt: v.number(),
    postId: v.union(v.id("posts"), v.null()),
  })
    .index("by_storage", ["storageId"])
    .index("by_post", ["postId", "createdAt"]),

  /** One vote per person per poll, never changed. */
  pollVotes: defineTable({
    postId: v.id("posts"),
    userId: v.id("users"),
    option: v.number(),
  }).index("by_post_user", ["postId", "userId"]),

  reactions: defineTable({
    postId: v.id("posts"),
    userId: v.id("users"),
    kind: vReactionKind,
  })
    .index("by_post_user", ["postId", "userId"])
    .index("by_user", ["userId"])
    .index("by_user_kind", ["userId", "kind"])
    .index("by_post_kind", ["postId", "kind"]),

  follows: defineTable({
    followerId: v.id("users"),
    followeeId: v.id("users"),
  })
    .index("by_follower", ["followerId"])
    .index("by_followee", ["followeeId"])
    .index("by_pair", ["followerId", "followeeId"]),

  repoFollows: defineTable({
    userId: v.id("users"),
    /** `github:owner/repo`, lowercased, as on posts. */
    repoKey: v.string(),
  })
    .index("by_user", ["userId"])
    .index("by_repo", ["repoKey"])
    .index("by_pair", ["userId", "repoKey"]),

  /**
   * Per-repository counts, created the first time someone follows the
   * repository. Only repositories GitHub reported as public get a row.
   */
  repoStats: defineTable({
    repoKey: v.string(),
    owner: v.string(),
    repo: v.string(),
    followerCount: v.number(),
  }).index("by_repo", ["repoKey"]),

  /**
   * Each reader's Following feed, written ahead by the fan-out jobs. `actorId`
   * is whose action put the post here (its author, or who reposted it);
   * `repoKey` is set when it came through a followed repository.
   */
  feedItems: defineTable({
    ownerId: v.id("users"),
    postId: v.id("posts"),
    reason: v.union(v.literal("author"), v.literal("repo"), v.literal("repost"), v.literal("tag")),
    actorId: v.union(v.id("users"), v.null()),
    repoKey: v.union(v.string(), v.null()),
    /** The followed topic or language it came through (`reason: "tag"`). */
    tag: v.optional(v.union(v.string(), v.null())),
    /** When the post (or the repost) happened: the feed's order. */
    at: v.number(),
  })
    .index("by_owner", ["ownerId", "at"])
    .index("by_owner_post", ["ownerId", "postId"])
    .index("by_owner_actor", ["ownerId", "actorId"])
    .index("by_owner_repo", ["ownerId", "repoKey"])
    .index("by_owner_tag", ["ownerId", "tag"])
    /** Deletes by post; with reason and actor, the items one repost added. */
    .index("by_post_reason_actor", ["postId", "reason", "actorId"]),

  /** One repost per person per post. The trigger keeps `posts.repostCount` and fans it out. */
  reposts: defineTable({
    userId: v.id("users"),
    postId: v.id("posts"),
  })
    .index("by_user", ["userId"])
    .index("by_post", ["postId"])
    .index("by_pair", ["userId", "postId"]),

  /**
   * `blockerId` blocked `blockedId`. Either direction hides each one's posts
   * from the other and stops replies, quotes, reposts, reactions, mentions
   * and follows between them.
   */
  blocks: defineTable({
    blockerId: v.id("users"),
    blockedId: v.id("users"),
  })
    .index("by_blocker", ["blockerId"])
    .index("by_blocked", ["blockedId"])
    .index("by_pair", ["blockerId", "blockedId"]),

  /**
   * What a person has muted from their feeds and notifications: an account
   * (`value` is its user id), a repository (its `repoKey`) or a word or
   * phrase (lowercased).
   */
  mutes: defineTable({
    userId: v.id("users"),
    kind: vMuteKind,
    value: v.string(),
  }).index("by_user_kind_value", ["userId", "kind", "value"]),

  /**
   * A report of a post or person. Each target's first open report is its
   * `lead`: the moderation queue pages through leads and gathers the rest
   * by target. Resolving a target closes all its open reports together.
   */
  reports: defineTable({
    /** Null for a post held automatically. */
    reporterId: v.union(v.id("users"), v.null()),
    target: vModTarget,
    reason: vReportReason,
    note: v.union(v.string(), v.null()),
    status: v.union(v.literal("open"), v.literal("resolved")),
    lead: v.boolean(),
    resolution: v.union(vResolution, v.null()),
    resolvedBy: v.union(v.id("users"), v.null()),
    resolvedAt: v.union(v.number(), v.null()),
  })
    .index("by_status", ["status", "lead"])
    .index("by_target", ["target.id", "status"])
    .index("by_reporter_target", ["reporterId", "target.id", "status"]),

  /** Every moderation action, for the log and for each target's history. */
  modActions: defineTable({
    moderatorId: v.id("users"),
    action: vModAction,
    target: vModTarget,
    note: v.union(v.string(), v.null()),
  }).index("by_target", ["target.id"]),

  /** Private saves, optionally in one of the person's folders. */
  bookmarks: defineTable({
    userId: v.id("users"),
    postId: v.id("posts"),
    folderId: v.optional(v.union(v.id("bookmarkFolders"), v.null())),
  })
    .index("by_user", ["userId"])
    .index("by_pair", ["userId", "postId"])
    .index("by_post", ["postId"])
    .index("by_user_folder", ["userId", "folderId"]),

  /**
   * A person's private saved excerpts. Nobody else sees one unless its owner
   * puts it in a public collection, and nobody else ever sees `note`.
   */
  snippets: defineTable({
    ownerId: v.id("users"),
    source: vPostSource,
    repoKey: v.string(),
    /** Private Markdown, at most 2,000 characters. */
    note: v.union(v.string(), v.null()),
    /** Where a forked snippet came from, for its credit. */
    forkOf: v.union(vForkOf, v.null()),
  })
    .index("by_owner", ["ownerId"])
    .index("by_owner_repo", ["ownerId", "repoKey"])
    .index("by_owner_lines", ["ownerId", "source.commitSha", "source.path", "source.startLine", "source.endLine"]),

  /**
   * The last daily check of a saved snippet against its branch (F29):
   * the branch head it was compared with, what was found, and the lines as
   * they are there now. Only the snippet's owner sees it.
   */
  /**
   * Who a person is to a repository they post about (F47): its owner, a
   * public member of the organization that owns it, or a top contributor;
   * null for none. Checked on GitHub when they post about it, and again
   * once a week old.
   */
  repoRoles: defineTable({
    repoKey: v.string(),
    userId: v.id("users"),
    role: v.union(vRepoRole, v.null()),
    checkedAt: v.number(),
  })
    .index("by_pair", ["repoKey", "userId"])
    .index("by_checked", ["checkedAt"]),

  snippetChecks: defineTable({
    snippetId: v.id("snippets"),
    ownerId: v.id("users"),
    /** The branch compared with: the snippet's ref, or the default branch. */
    branch: v.string(),
    headSha: v.string(),
    status: vCheckStatus,
    current: v.union(vCurrentLines, v.null()),
    checkedAt: v.number(),
  }).index("by_snippet", ["snippetId"]),

  /**
   * An ordered list of snippets and posts. Its title, description and item
   * notes are public text once it is public. `listed` is public, not removed
   * by moderators and not held, kept on every write so public lists read one
   * index.
   */
  collections: defineTable({
    ownerId: v.id("users"),
    title: v.string(),
    /** From the title at creation, unique per owner; it doesn't change. */
    slug: v.string(),
    description: v.union(v.string(), v.null()),
    visibility: v.union(v.literal("private"), v.literal("public")),
    itemCount: v.number(),
    removedAt: v.union(v.number(), v.null()),
    /** A new account's link-heavy collection waits for a moderator. */
    heldAt: v.union(v.number(), v.null()),
    listed: v.boolean(),
    /**
     * A tour (F38): read one step at a time in the reader. Absent on
     * collections made before tours, which are not tours.
     */
    isTour: v.optional(v.boolean()),
    /** The one public repository a tour's file steps come from, set by its first file step. */
    tourRepo: v.optional(v.union(v.object({ owner: v.string(), repo: v.string(), repoKey: v.string() }), v.null())),
    /** When an admin made this tour a staff pick, shown on Explore; null or absent otherwise. */
    staffPickAt: v.optional(v.union(v.number(), v.null())),
    /** The tour library's area (`TOUR_AREAS` in lib/tours.ts); null or absent when it has none. */
    area: v.optional(v.union(v.string(), v.null())),
  })
    .index("by_owner", ["ownerId"])
    .index("by_owner_slug", ["ownerId", "slug"])
    .index("by_owner_listed", ["ownerId", "listed"])
    .index("by_tour_repo", ["isTour", "tourRepo.repoKey", "listed"])
    .index("by_staff_pick", ["isTour", "listed", "staffPickAt"])
    .index("by_tour_area", ["isTour", "listed", "area", "staffPickAt"]),

  /** One entry of a collection, ordered by `position` (midpoints on a move). */
  collectionItems: defineTable({
    collectionId: v.id("collections"),
    item: v.union(
      v.object({ kind: v.literal("snippet"), id: v.id("snippets") }),
      v.object({ kind: v.literal("post"), id: v.id("posts") }),
      /** A tour's file step (F38): a whole file or a range of it, pinned to a commit, read in the reader. */
      v.object({ kind: v.literal("file"), step: vFileStep }),
    ),
    /** Public, unlike a snippet's own note. */
    note: v.union(v.string(), v.null()),
    position: v.number(),
  })
    .index("by_collection_position", ["collectionId", "position"])
    .index("by_collection_item", ["collectionId", "item.id"])
    .index("by_item", ["item.id"]),

  /** A person's bookmark folders. `count` is kept by the bookmarks trigger. */
  bookmarkFolders: defineTable({
    userId: v.id("users"),
    name: v.string(),
    /** `name` lowercased, so names are unique per person whatever their case. */
    nameLower: v.string(),
    count: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_user_name", ["userId", "nameLower"]),

  /**
   * One row per group: "Ana and 4 others reacted to your post" is one row
   * with `groupKey` "reaction:<postId>", the latest three actors and a count.
   */
  notifications: defineTable({
    userId: v.id("users"),
    kind: vNotificationKind,
    groupKey: v.string(),
    postId: v.union(v.id("posts"), v.null()),
    /** The most recent actors first, at most three. */
    actorIds: v.array(v.id("users")),
    count: v.number(),
    latestAt: v.number(),
    readAt: v.union(v.number(), v.null()),
    /** The saved snippet a code alert is about. */
    snippetId: v.optional(v.id("snippets")),
    /** The followed repository a watch alert is about. */
    repoKey: v.optional(v.string()),
    /** The week a digest covers, like `2026-W50`. */
    week: v.optional(v.string()),
    /** The public collection or tour a mention is in (F54), instead of a post. */
    collectionId: v.optional(v.id("collections")),
  })
    .index("by_user_latest", ["userId", "latestAt"])
    .index("by_user_kind", ["userId", "kind", "latestAt"])
    .index("by_user_group", ["userId", "groupKey"]),

  /**
   * What OpenHub found on someone's GitHub account (F55): the members they
   * follow there, matched by GitHub id. One row per person, written at
   * sign-up and by "Find people you follow on GitHub".
   */
  githubImports: defineTable({
    userId: v.id("users"),
    /** Members they follow on GitHub, in GitHub's order, at most 200. */
    following: v.array(v.id("users")),
    /** Public repositories they starred on GitHub, as `owner/repo`, at most 300 (8.2). */
    starred: v.optional(v.array(v.string())),
    /** When GitHub was last read; null when they dismissed the card before it ever was. */
    checkedAt: v.union(v.number(), v.null()),
    /** When they closed the home feed's card. */
    dismissedAt: v.union(v.number(), v.null()),
  }).index("by_user", ["userId"]),

  /**
   * The latest stable release of each followed repository (F55, 8.5), read
   * daily. `tag` is null when GitHub lists none (or the repository is gone).
   */
  releases: defineTable({
    repoKey: v.string(),
    owner: v.string(),
    repo: v.string(),
    tag: v.union(v.string(), v.null()),
    name: v.union(v.string(), v.null()),
    url: v.union(v.string(), v.null()),
    publishedAt: v.union(v.number(), v.null()),
    previousTag: v.union(v.string(), v.null()),
    checkedAt: v.number(),
  }).index("by_repo", ["repoKey"]),

  /** Each user's unread notification count, kept apart from `users` so a busy inbox doesn't re-run every query that shows the user. */
  inboxes: defineTable({
    userId: v.id("users"),
    unread: v.number(),
  }).index("by_user", ["userId"]),

  /** v2: migrated into `reactions` (kind "like"), then dropped. */
  likes: defineTable({
    postId: v.id("posts"),
    userId: v.id("users"),
  })
    .index("by_post_user", ["postId", "userId"])
    .index("by_user", ["userId"]),

  /** v2: migrated into `posts` as replies, then dropped. */
  comments: defineTable({
    postId: v.id("posts"),
    authorId: v.id("users"),
    body: v.string(),
  }).index("by_post", ["postId"]),
});
