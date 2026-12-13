# Phases 0 and 1: foundations and social core

Phase 0 changes no screens. It makes phase 1 safe to build: one write path,
the v3 post model, rate limits, background jobs, visibility checks and
roles. Phase 1 turns OpenHub into a network: follows, two feeds, replies,
reposts, bookmarks, notifications, blocking and reporting.

Each item below is one issue: a vertical slice that ships on its own and
keeps typecheck, lint, tests and the production build green. Sizes are rough:
**S** ≈ half a day, **M** ≈ 1–2 days, **L** ≈ 3+ days.

---

## Phase 0: foundations

### 0.1 One write path with triggers — M

**Why:** every later count and fan-out depends on writes being observed.

- Add `convex-helpers`. Create `convex/functions.ts` exporting `mutation` and
  `internalMutation`, wrapped with `Triggers` (`customMutation` +
  `triggers.wrapDB`).
- ESLint: `no-restricted-imports` bans `mutation`/`internalMutation` from
  `./_generated/server` outside `convex/functions.ts`.
- Move today's denormalised counts to triggers: `likes` maintains
  `posts.likeCount`, and `comments` maintains `posts.commentCount`, until
  0.3 replaces both. Remove the hand-written increments from `social.ts`.

**Done when:** liking or unliking (and deleting a post with likes) keeps
`likeCount` exact in convex-test, including concurrent likes. Lint fails if
a file imports the raw `mutation`.

### 0.2 Rate limiting — S

- Mount `@convex-dev/rate-limiter` in `convex/convex.config.ts`. Define the
  named limits from the [plan](README.md#rate-limits) in `convex/limits.ts`.
  An account counts as "new" for 7 days after `users._creationTime`.
- Replace `insertPost`'s scan of recent posts with `rateLimiter.limit(ctx, "post", { key: userId })`.
- A `ConvexError` gives a friendly message with a retry time. The composer shows it.

**Done when:** tests cover the limit and the retry-after message. No query
scans a user's posts to rate-limit.

### 0.3 Post model v3 and migrations — L

**Why:** replies become posts (F21), reactions replace likes (F23), and a post can hold several sources (F10).

- Schema: add the optional fields from [Data model v3](README.md#data-model-v3) that phase 1 needs:
  - `isReply` (boolean), `replyToId`, `rootId`, `quoteOfId`
  - `sources` (array of `Source`, with `kind: "lines"` only for now)
  - `reactionCounts` (`{ like, til, bug, clean, wow }`) and `reactionTotal`
  - `replyCount`, `repostCount`, `quoteCount`, `bookmarkCount`
  - `removedAt`, `removedReason`
- Indexes:
  - `by_top_level` `["isReply"]` for the global feed
  - `by_author_kind` `["authorId", "isReply"]`
  - `by_repo_kind` `["repoKey", "isReply"]`
  - `by_reply_to` `["replyToId"]`, `by_root` `["rootId"]`, `by_quote_of` `["quoteOfId"]`
- New table `reactions { postId, userId, kind }` with indexes
  `by_post_user`, `by_user` and `by_post_kind`. A trigger maintains
  `reactionCounts` and `reactionTotal`.
- Mount `@convex-dev/migrations`. Write four migrations:
  1. `posts`: copy `source` → `sources: [{ kind: "lines", ...source }]`, set
     `isReply: false`, and zero the new counts.
  2. `comments` → reply posts. Each comment becomes a post with
     `isReply: true`, `replyToId = rootId = postId`, keeping
     `_creationTime` order in a `createdAt` field. Likes don't exist on
     comments, so none move.
  3. `likes` → `reactions` with kind `like`, so counts come out identical.
     `social.toggleLike` becomes `social.react({ postId, kind | null })`,
     and the heart keeps working through it.
  4. After a verified run: make the new fields required, remove `source`,
     `likeCount` and `commentCount` from the schema, and delete the `likes`
     and `comments` tables with their functions.
- Reads are compatible during the migration: `toPostView` reads `sources ?? [source]`.
- **Deploy:** step 1 deploys the widened schema. Then run
  `npx convex run migrations:run '{fn: "..."}' --prod` for 1 and 2, verify
  the counts, and deploy step 3. Document this in `docs/SETUP.md`.

**Done when:** migrations are idempotent in tests (safe to run twice), and
production holds no `likes` or `comments` rows, and no posts without
`sources`. Every post's `reactionTotal` equals its old `likeCount`.

### 0.4 Visibility and soft delete — M

- `convex/visibility.ts`: `canSee(ctx, viewerId, post)` and
  `filterVisible(ctx, viewerId, posts, { feed: boolean })`. Phase 0 checks
  `removedAt` and author suspension. Phase 1 adds blocks and mutes.
- Every query that returns posts calls it: `feed`, `byRepo`, `byAuthor`,
  `get`, and later every new list.
- Authors delete with `posts.remove`. A post that has no replies is hard
  deleted, as today. A post with replies becomes a tombstone (`removedAt`,
  "This post was deleted") so its thread keeps its shape.

**Done when:** tests cover a tombstone with replies, a hard delete without
replies, and a suspended author's posts hidden from every list.

### 0.5 Roles and suspension — S

- `users.role` (`"user" | "moderator" | "admin"`, default `"user"`) and
  `users.suspendedAt`.
- A new Convex env var, `ADMIN_GITHUB_LOGINS` (comma-separated), is declared
  as optional in `convex.config.ts`. `onSignIn` promotes the logins listed.
  Set `ADMIN_GITHUB_LOGINS=7HR4IZ3` on the production deployment.
- `requireRole(ctx, "moderator")` helper. Suspended users can sign in and
  read, but every mutation rejects them with a clear message.

### 0.6 Background job queue — S

- Mount `@convex-dev/workpool` as `fanout` (max parallelism 4) and
  `notify` (max parallelism 8).
- `convex/fanout.ts` holds a no-op `fanOutPost` job, wired from the posts
  trigger, so 1.4 only fills it in.

### 0.7 Test harness for components — S

- Register the components (rate limiter, workpool, migrations) in
  convex-test, following each component's README.
- Add a `tests/helpers.ts` with `makeUser`, `asUser` and `makePost` so every
  phase 1 test stays short.

---

## Phase 1: social core

### 1.1 Threaded replies (F21) — L

- **Write:** `posts.reply({ postId, body })` for a text reply, and
  `publishWithSource` with `replyToId` for a reply with code. Composer links
  from the reader carry `replyTo`. The rate limit is shared with posts.
- **Triggers:** maintain the parent's `replyCount`, set `rootId` from the
  parent (`parent.rootId ?? parent._id`), and notify the parent's author
  (1.8).
- **Read:**
  - `posts.replies({ postId, paginationOpts })` via `by_reply_to`, oldest
    first, with the author's own replies first.
  - `posts.context({ postId })` returns the ancestors chain (up to 5) for a
    reply's page.
- **UI:**
  - The post page shows the ancestors (compact) above the post, then replies.
    Each reply shows its own first two replies and "Show N more replies".
  - Reply cards reuse `PostCard` with `variant="reply"`, which has a
    connector line and smaller padding.
  - The reply box sits under the post, and on phones as a sticky bottom bar.
  - "Replying to @login" is shown on replies wherever they appear.
- Replies stay out of the Home, repository and profile Posts lists, which
  query with `isReply = false`. A Replies tab on the profile comes in F46.

**Done when:**
- replies can be reacted to;
- a reply can quote code;
- deleting a post that has replies leaves a tombstone;
- reply counts stay exact;
- the old comments UI is removed.

### 1.2 Follow people (F1) — M

- **Tables:** `follows { followerId, followeeId }`, indexes `by_follower`,
  `by_followee`, `by_pair`.
- **Mutations:** `social.follow` and `social.unfollow`. Both are idempotent and rate-limited. You can't
  follow yourself, someone who blocks you, or someone you block.
- **Triggers:** maintain `users.followerCount`/`followingCount`, and notify
  the person followed (1.8).
- **Queries:** `social.isFollowing`, and paginated
  `social.followers`/`social.following`, each returning `PublicUser` plus
  `viewerFollows`.
- **UI:**
  - A Follow / Following button (hovering it shows "Unfollow") on the
    profile header and in hover cards.
  - Counts on the profile, linking to `/u/<login>/followers` and `/following`.
  - A `FollowButton` component with an optimistic update.

### 1.3 Follow repositories (F2) — M

- **Tables:** `repoFollows { userId, repoKey }` with indexes `by_user`,
  `by_repo` and `by_pair`.
- **Repository counts:** `repoStats { repoKey, followerCount, ... }` is
  created lazily on first follow or post, and phase 3 extends it.
- **Mutations:** follow and unfollow repositories. The repository must be
  public: check it with `fetchRepoMeta` once, then cache the result in
  `repoStats`.
- **UI:**
  - A Follow button and follower count in `RepoHeader`, as a client island
    in the server header.
  - A "Repositories" tab on `/u/<login>/following`.

### 1.4 Following feed with fan-out (F3, part 1) — L

- **Tables:** `feedItems { ownerId, postId, reason: "author" | "repo" | "repost", actorId }`
  with indexes `by_owner` (by creation), `by_owner_post` and
  `by_owner_actor`.
- **Fan-out:** `fanOutPost` (workpool) runs on a top-level post or a repost.
  - It pages followers via `follows.by_followee` and repository followers via
    `repoFollows.by_repo`, 200 at a time.
  - It inserts rows, skipping existing `(owner, post)` pairs and blocked
    pairs, then re-enqueues itself with a cursor.
  - The author gets their own post in their feed immediately, in the same
    mutation.
- **Backfill and cleanup:**
  - Following someone backfills their 20 most recent posts. Following a
    repository backfills its 20 most recent posts.
  - Unfollowing schedules deletion of that actor's items via `by_owner_actor`.
- **Read:** `feed.following({ paginationOpts })` reads `by_owner` newest
  first. Each item is joined with its post, passed through `filterVisible`,
  and returned with `reason` and `actor` for the "↻ reposted" and "from
  tokio-rs/mini-redis" lines.
- **UI:** Home gets tabs *For you* | *Following*. The choice is remembered in
  localStorage. Signed-out visitors see *For you* only. An empty Following
  tab suggests people and repositories to follow.
- **Retention:** a cron prunes `feedItems` older than 60 days.

**Done when:** tests cover fan-out to 450 followers across several batches,
no duplicates when the author and the repository are both followed, unfollow
cleanup, and block skipping.

### 1.5 For you, version 1 (F3, part 2) — M

- `feed.forYou({ bucket, offset })`. `bucket` is the current time rounded to
  10 minutes and sent by the client, so the query result is cached and stable
  while scrolling.
- **Candidates:** top-level posts from the last 72 hours (`by_top_level`,
  newest first, up to 500).
- **Score:**
  `(1 + reactions + 2·replies + 3·reposts + 2·quotes + bookmarks) / (ageHours + 2)^1.5`,
  then:
  - ×1.6 if you follow the author;
  - ×1.4 if you follow the repository;
  - ×0.3 if you already engaged with the post.
- Returns 20 at a time by offset. The formula is in `convex/ranking.ts` with
  unit tests, and `docs/ARCHITECTURE.md` explains it in plain words.
- Signed-out visitors get the same score without affinity.

### 1.6 Reposts and quote posts (F8) — M

- **Tables:** `reposts { userId, postId }` with indexes `by_user`, `by_post`
  and `by_pair`. `feedItems.by_post` became `by_post_reason_actor`, so an
  undo finds exactly the items one repost added.
- **Repost:** `social.setRepost({ postId, reposted })`, idempotent and
  rate-limited with reactions and bookmarks (`react`). Suspended accounts
  can undo but not repost.
  - Triggers maintain `repostCount` and notify the author.
  - A repost goes into the reposter's own feed at once, and
    `fanout.fanOutRepost` adds it to their followers' feeds with reason
    `"repost"`, at the time of the repost. `fanout.removeRepost` takes those
    items out on undo, except that a reader who follows the post's author or
    repository keeps it under that reason. Both jobs stop if the repost was
    undone or redone in the meantime.
  - Replies can be reposted. Removed posts, and posts the reposter can't
    see, can't. Deleting a post deletes its reposts.
- **Quote:** the composer accepts `?quote=<postId>`, and `posts.createText`
  (or `publishWithSource`) stores `quoteOfId` after checking the quoted post
  exists, isn't removed and passes `canSee`. Replies can't quote.
  - Triggers maintain `quoteCount` and notify (once, even if the quote also
    @mentions the author).
  - `PostCard` renders a `QuotedPost`: a compact card whose code is cut to
    6 lines, linking to the original.
  - A quote of a deleted, removed or invisible post shows "This post is
    unavailable".
- **UI** (changed at review: icons, no labels):
  - The repost icon sits second in the action row with its count, and
    opens a small menu: Repost / Undo repost, and Quote.
  - The post page shows the repost count on that icon, and a quote icon with
    the quote count under the row, linking to `/posts/<id>/quotes`.

### 1.7 Reactions row (F23) — S

- **Row, not a picker** (changed at review): all five kinds are outline
  icons in the post's action row, each with its count: like, TIL, bug?,
  clean, mind-blown. Tapping another kind moves your reaction, tapping
  yours removes it, so each person has one per post.
- **Count:** each icon shows its own count when above zero. The post page
  lists who reacted, with a tab per kind.
- **Ranking:** `reactionTotal` replaces likes in the 1.5 score.
- **Accessibility:** each icon is a toggle button with `aria-pressed`, and an
  `aria-label` and `title` naming the kind and its count.

### 1.8 Bookmarks (F19) — S

- **Tables:** `bookmarks { userId, postId, folderId: null }` with indexes
  `by_user`, `by_pair` and `by_user_folder` (folders arrive in F20).
- **Mutations:** a toggle. A trigger maintains `bookmarkCount`, which
  only feeds ranking and is never shown.
- **UI:**
  - A bookmark icon in the post action row.
  - A `/bookmarks` page, newest first.
  - A Bookmarks item in the side nav, and in the profile menu on phones.

### 1.9 Notifications (F49) — L

- **Tables:** `notifications { userId, kind, groupKey, postId, actorIds (latest 3), count, latestAt, readAt }`.
  - Indexes: `by_user_latest` `["userId", "latestAt"]` and `by_user_group`
    `["userId", "groupKey"]`.
  - `kind`: `reaction | reply | repost | quote | follow | mention`.
  - `groupKey`: `${kind}:${postId}`, or `follow:${day}`.
- **Creating them:** `notify(ctx, {...})` in `convex/notify.ts` is called
  from triggers. It skips:
  - your own actions;
  - blocked pairs;
  - suspended actors.

  It upserts the group row: increment `count`, push the actor, bump
  `latestAt`, and clear `readAt`. The counter `users.unreadNotifications`
  goes up when a group goes from read to unread. Removing a reaction doesn't
  delete the notification, and changing its kind doesn't send another.
- **Reading:**
  - `notifications.list` is paginated.
  - `notifications.unreadCount` reads the counter.
  - `notifications.markAllRead` resets the counter, and patches only the
    unread groups, via `by_user_latest` until the first read one.
- **UI:**
  - `/notifications`, with an *All* | *Mentions* tab. Groups read like "Ana
    and 4 others reacted to your post", with the post excerpt.
  - A bell in the side nav and the phone tab bar, with a live unread badge.
    The phone tab bar becomes: Home, Explore, Notifications, Profile.
  - Opening the page marks everything read.

**Done when:** tests cover grouping, the unread counter going up and down,
blocked actors creating nothing, and self-actions creating nothing.

### 1.10 Mute and block (F6) — M

- **Tables:**
  - `blocks { blockerId, blockedId }` with indexes `by_blocker`,
    `by_blocked` and `by_pair`.
  - `mutes { userId, kind: "user" | "repo" | "word", value }` with index
    `by_user_kind_value`, which also serves "all of a person's mutes of one
    kind". `value` is a user id, a `repoKey`, or a lowercased word.
- **Blocking** (`privacy.block` / `unblock`, open to suspended accounts):
  - Removes follows in both directions, and their feed items (through the
    follows trigger). Unblocking restores nothing.
  - Blocks replies, quotes, reposts, reactions, bookmarks, mentions and
    follows either way: every write that checks `canSee` refuses, `follow`
    refuses, and `notify` skips blocked pairs.
  - Hides both people's posts from each other in every list and thread,
    and in quote cards, through `canSee` (now `ViewerRules` in
    `convex/visibility.ts`). Fan-out skips readers in a blocked pair with
    the author.
- **Muting** (`privacy.muteUser`, `muteRepo`, `muteWord`, `unmute`): hides
  content from the Home feeds (For you, Following, the global feed) and
  notifications, including reposts by a muted account. Profiles, threads and
  a repository's own discussion still show it. Word mutes match whole words
  and phrases, case-insensitive (`matchesMutedWord` in `lib/source.ts`), at
  most 200 per person. `notify` also skips accounts the recipient muted.
  Search arrives in phase 3 and will apply the same rules.
- **UI:**
  - The post menu ("…") has "Mute @x", "Mute owner/repo" and "Block @x" on
    others' posts. A profile has a "…" pill with Mute / Unmute and Block /
    Unblock.
  - `/settings/privacy` (account menu, and a gear on your own profile on
    phones) has tabs Blocked, Muted, Repositories and Words, each with undo,
    and a field to add mute words.
  - A blocked profile says "You blocked @x" with an Unblock button; the
    other side sees "@x blocked you." Neither shows posts or Follow.

### 1.11 Reports and moderation (F51) — M

- **Tables:**
  - `reports { reporterId, target: { kind: "post" | "user", id }, reason, note, status, lead, resolution, resolvedBy, resolvedAt }`
    with indexes `by_status` (`status`, `lead`), `by_target`
    (`target.id`, `status`) and `by_reporter_target`. `reporterId` is null
    for automatic reports. Each target's first open report is its `lead`,
    so the queue paginates by group.
  - `modActions { moderatorId, action, target, note }` with index `by_target`.
- **Reporting:** "Report" in the post and profile menus opens a dialog with
  the reasons spam, harassment, private or leaked code, impersonation and
  other, plus an optional note. It's rate-limited (20 a day), and one open
  report per reporter per target (`reports.create`).
- **Moderation:** `/admin/reports`, for moderators only (`requireRole` on
  every function in `convex/moderation.ts`).
  - A queue of open reports, grouped by target, showing the content, with a
    Log tab of every action.
  - Actions (`moderation.act`): dismiss, remove the post (`removedAt` +
    reason, visible to the author as "Removed by moderators"; the text is
    kept), approve a held post, suspend the user (or a post's author), and
    restore or unsuspend from the log. Moderators can't suspend moderators
    or admins.
  - Every action writes `modActions` and closes the target's open reports.
- **Automatic limits:** accounts under 7 days old get the stricter rate
  limits (0.2), and posts from them containing more than 3 links are held
  for review (`posts.heldAt` plus an automatic report). Only the author
  sees a held post; counts, notifications and fan-out wait for approval.

---

## Navigation after phase 1

| Surface | Items |
| --- | --- |
| Side nav | Home, Explore, Notifications (badge), Bookmarks, Profile, Write |
| Phone tab bar | Home, Explore, Notifications (badge), Profile |
| Profile menu (phone) | Bookmarks, Settings, Sign out |
| Post actions | Reply, Repost/Quote, React, Bookmark, Share |
| Post menu | Copy link, Mute @x, Block @x, Report (others) or Delete (yours) |

## Build order

```
0.1 ─┬─ 0.2
     ├─ 0.3 ── 0.4 ── 0.5
     └─ 0.6 ── 0.7
             │
1.1 replies ─┤
1.2 follow people ── 1.3 follow repos ── 1.4 following feed ── 1.5 for you
1.6 reposts/quotes (needs 1.4 for fan-out)
1.7 reactions picker (after 0.3)
1.8 bookmarks (independent)
1.9 notifications (after 1.1, 1.2, 1.6, 1.7 so every kind exists; the table can land first)
1.10 mute/block (after 1.2, 1.4) ── 1.11 reports
```

**Sensible first release:** 0.1–0.7, then 1.1, 1.2, 1.7, 1.8, 1.9. That is
replies, following people, reactions, bookmarks and notifications. Then
1.3–1.6 for feeds and reposts, and 1.10–1.11 for safety, before any public
launch push.

## Checks for every issue

- Convex functions validate arguments and returns, use an index for each
  read, paginate growing lists, and throw `ConvexError` for messages users
  should see.
- Authorization covers: signed-out users, suspended users, blocked pairs, and
  acting on someone else's content.
- No private-repository data appears in any new list.
- UI checked at 390, 768 and 1440px, in light and dark.
- `docs/` updated: `ARCHITECTURE.md` (data flow), `DESIGN.md` (new
  components), and the roadmap checkbox.
