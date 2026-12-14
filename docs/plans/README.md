# v3 plan: a social network for code

This is how the 52 features in [`ROADMAP.md`](../ROADMAP.md) get built. It covers
the architecture every phase shares, the data model, the order of the
phases and the decisions still open. The plan for each phase, at issue level,
lives next to this file:

| Phase                        | Plan                                                     | Status            |
| ---------------------------- | -------------------------------------------------------- | ----------------- |
| 0. Foundations               | [`phase-0-1.md`](phase-0-1.md)                           | Shipped           |
| 1. Social core               | [`phase-0-1.md`](phase-0-1.md)                           | Shipped           |
| 2. Conversation and snippets | [`phase-2.md`](phase-2.md)                               | Shipped           |
| 3. Discovery                 | [`phase-3.md`](phase-3.md), [`phase-3b.md`](phase-3b.md) | 3a and 3b shipped |
| 4. Rich posts and reach      | [`phase-4.md`](phase-4.md), [`phase-4b.md`](phase-4b.md) | Shipped           |
| 5. Depth and retention       | [`phase-5.md`](phase-5.md)                               | Planned           |
| GitHub owner pages (F53)     | [`github-owners.md`](github-owners.md)                   | Done              |
| Tagging people (F54)         | [`tagging.md`](tagging.md)                               | Done (7.3 waits)  |
| GitHub integrations (F55)    | [`github-integrations.md`](github-integrations.md)       | Done              |

Each phase ends in a working, deployed product. Within a phase, every issue is
a vertical slice: schema, Convex functions, UI, tests, docs, with typecheck,
lint, tests and build passing (`AGENTS.md`, delivery rules).

## What stays true

These rules from v2 hold for every feature here:

- **Code is quoted, never uploaded.** The server fetches every excerpt from
  GitHub at a full commit SHA. The client sends only coordinates. This also
  covers diffs, suggested changes and saved snippets. The one exception is
  **F30 original snippets**, which are the user's own text and are labelled
  as not coming from a repository.
- **Public repositories only.** Nothing private reaches posts, feeds, search,
  snippets, notifications or emails.
- **GitHub is read-only.** OpenHub never writes to GitHub.
- **Every read path has an index**, growing lists are paginated, and counts
  are maintained, never computed with `.collect().length`.

## Shared architecture

### Writes go through one wrapped `mutation`

Counts (likes, replies, reposts, followers) and fan-out (feeds,
notifications) must stay correct whichever mutation writes. Phase 0
introduces convex-helpers **Triggers** and a wrapped `mutation` exported from
`convex/functions.ts`. ESLint `no-restricted-imports` bans the raw `mutation`
from `_generated/server` everywhere else. Triggers run in the same
transaction as the write.

| Trigger on                                    | Keeps in sync                                                            |
| --------------------------------------------- | ------------------------------------------------------------------------ |
| `reactions`                                   | `posts.reactionCounts` and `reactionTotal`, a notification to the author |
| `posts` (insert with `replyToId`)             | parent `replyCount`, root `threadReplyCount`, a notification             |
| `posts` (insert with `quoteOfId`) / `reposts` | `repostCount` / `quoteCount`, a notification                             |
| `follows`                                     | `users.followerCount` / `followingCount`, a notification                 |
| `posts` (insert, top level)                   | feed fan-out job (scheduled, see below)                                  |

Hot counters (views, F25) use `@convex-dev/sharded-counter`. Ranked and range
counts (trending, F34) use `@convex-dev/aggregate`.

### Feeds are written ahead (fan-out on write)

The Following feed (F3) reads one index, `feedItems.by_owner`, newest first.
When a top-level post or repost commits, a trigger schedules a
`@convex-dev/workpool` job. The job pages through the author's followers and
the repository's followers, and inserts a `feedItems` row for each, 200 per
batch. Why fan-out on write:

- Reads stay one indexed, paginated query, whatever a user follows. Merging
  hundreds of followed authors at read time does not paginate well on Convex.
- The cost lands on posting, which is rare, not on reading, which is constant.
- Mutes, blocks and feed tuning (F6, F7) are applied at read time, so changing
  them takes effect immediately without rewriting feeds.

Duplicates are prevented by a `by_owner_post` index: one row per post per
reader, keeping the first reason. Fan-out skips readers who block the author.
Old rows can be pruned by a cron after 60 days.

_For you_ (F3) is computed at read time from candidates: recent posts from
followed topics (F4), trending posts (F34) and engagement from people you
follow. These are scored by recency, engagement and affinity, then cut to a
page. Version 1 is a simple, explainable formula in `convex/ranking.ts`.

### One visibility check for every read

`convex/visibility.ts` exports `canSee(ctx, viewer, post)` and `filterVisible`.
Every query that returns posts uses them: feeds, the repository discussion,
profiles, search, notifications and embeds. They hide:

- removed posts (`removedAt`) and posts from suspended users;
- posts from users the viewer blocks or who block the viewer (F6);
- muted users, repositories and words (F6), and feed tuning (F7), in feeds only.

Queries over-read slightly (`take(n * 2)`) and filter, using convex-helpers
`stream(...).filterWith(...)` with `maximumRowsRead` for paginated lists.

### Rate limits

`@convex-dev/rate-limiter` replaces the hand-written post limit. Limits are
named and stricter for accounts younger than 7 days:

| Action                  | Limit (new account) |
| ----------------------- | ------------------- |
| post or reply           | 30/hour (10/hour)   |
| react, bookmark, repost | 300/hour            |
| follow                  | 100/hour (30/hour)  |
| report                  | 20/day              |
| media upload            | 40/day (10/day)     |

### Background work

| Need                                                      | Tool                                                                                 |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Feed fan-out, notifications for mentions                  | `@convex-dev/workpool` (bounded parallelism, retries)                                |
| Trending scores, snippet change checks, digests           | `convex/crons.ts`                                                                    |
| Schema changes (`source` → `sources`, comments → replies) | `@convex-dev/migrations`                                                             |
| GitHub calls from Convex                                  | existing actions, wrapped with `@convex-dev/action-cache` where results are reusable |

### Roles

`users.role`: `"user" | "moderator" | "admin"`. The first admins come from a
Convex environment variable, `ADMIN_GITHUB_LOGINS`, applied at sign-in. At
launch it is `7HR4IZ3`.
Moderators are appointed in the admin page. All moderation actions are logged.

## Data model v3

New fields on existing tables, and new tables, in the phase that introduces
them. Every index here backs a read path in the phase plans.

```ts
users: + bio, links[], location, pinnedPostId, role, followerCount, followingCount,
         postCount, createdAt-derived "isNew", suspendedAt, readingActivityPublic (F48)

posts: + kind: "post" | "question" | "poll"              (F24, F16)
       + replyToId, rootId, threadIndex, threadCount       (F21, F11)
       + quoteOfId                                         (F8)
       + sources: Source[]            // replaces `source` (F10, F12, F13)
       + attachments: Attachment[]                         (F9)
       + reactionCounts: { like, til, bug, clean, wow }, reactionTotal   (F23)
       + replyCount, repostCount, quoteCount, bookmarkCount
       + acceptedReplyId                                   (F24)
       + editedAt, removedAt, removedReason                (F15, F51)
       + anchor: { sourceIndex, startLine, endLine } | null, anchorCounts (F22)
  indexes: by_author, by_repo, by_reply_to, by_root, by_quote_of,
           by_repo_path (F41), search index on body (F35)

Source = { kind: "lines", ...vSource }                     // today
       | { kind: "diff", owner, repo, baseSha, headSha, path, hunks, ... }  (F12)
       | { kind: "suggestion", lines: vSource, proposed: string }           (F13)
       | { kind: "original", language, title, code }                        (F30)

reactions      { postId, userId, kind }              by_post_user, by_user, by_post_kind  (F23, replaces likes)
follows        { followerId, followeeId }            by_follower, by_followee, by_pair
repoFollows    { userId, repoKey }                   by_user, by_repo, by_pair
topicFollows   { userId, topic }                     by_user, by_topic             (F4)
feedItems      { ownerId, postId, reason, actorId }  by_owner, by_owner_post
reposts        { userId, postId }                    by_user, by_post, by_pair
bookmarks      { userId, postId, folderId? }         by_user, by_user_folder, by_pair
bookmarkFolders{ userId, name, count }               by_user                       (F20)
notifications  { userId, kind, actorId, postId|null, groupKey, readAt|null }
                                                     by_user, by_user_group, by_user_unread
blocks         { blockerId, blockedId }              by_blocker, by_blocked, by_pair
mutes          { userId, kind: user|repo|word, value } by_user
reports        { reporterId, target, reason, status, resolvedBy } by_status, by_target
modActions     { moderatorId, action, target, note } by_target
snippets       { ownerId, source: Source, repoKey, note, forkOf }   (F26, F28, F33)
                                                     by_owner, by_owner_repo  (private; public only in collections)
collections    { ownerId, title, slug, description, visibility, itemCount, removedAt, isTour } (F27, F38)
                                                     by_owner, by_owner_slug
collectionItems{ collectionId, item: snippet|post|file, note, position }
                                                     by_collection_position, by_item
repoStats      { repoKey, posts24h, posts7d, score, topics[], language } (F34, F36)
repoTopics     { repoKey, topic }                    by_topic, by_repo  (join table)
postTags       { postId, tag }                       by_tag, by_post    (F17)
fileStats      { repoKey, path, postCount }          by_repo            (F39)
polls / pollVotes, drafts, readEvents, repoRoles, snippetChecks  (phases 4–5)
```

`likes` and `comments` stay until the phase 0 migrations have moved likes
into `reactions` (kind `like`) and comments into `posts` as replies. Then
both tables are dropped.

## Phases

The order follows dependencies. Social features need the graph. Snippet and
discovery features need the post model settled. Reach features go last, so
what is shared is already worth sharing.

```
Phase 0 ──► Phase 1 ──► Phase 2 ──► Phase 3 ──► Phase 4 ──► Phase 5
schema,     follow,     snippets,   discovery,  media,      depth,
triggers,   feeds,      threads,    search,     diffs,      alerts,
safety      replies,    line        trending,   embeds,     reader
            notifs      comments    profiles    sharing     power tools
```

### Phase 2 outline: conversation and snippets

Planned issue by issue in [`phase-2.md`](phase-2.md), which supersedes this
outline where they differ.

- **Snippets library (F26, F28, F33).** Add **Save** to the reader's selection
  toolbar, next to Discuss. It calls a `snippets.save` action that re-fetches
  the lines the same way `publishWithSource` does, then inserts a snippet.
  `/snippets` is the library. Every snippet can be posted ("Share"), noted and
  forked. Forks keep `forkOfId` and show "forked from".
- **Collections (F27).** `/u/<login>/c/<slug>`. Items are ordered by a
  fractional `position`, so reordering is a single write. Public collections
  are listed on the profile (F46).
- **Several snippets per post (F10).** The composer gains "Add another
  snippet", using a reader picker for files in the same repository first. The
  server verifies each source and caps a post at 4 sources and 200 lines in
  total. `PostCard` renders a tabbed or stacked source group.
- **Threads (F11).** "Add to thread" in the composer. A thread is a chain of
  your own replies to your own post (`threadIndex`). The post page shows
  the thread first, then other replies.
- **Line comments (F22).** Select lines in a post's snippet, then Reply. The
  reply stores an `anchor`, and anchored replies show as markers on the
  snippet's lines.
- **Questions (F24).** The composer has a "Question" toggle. The author can
  accept one reply. Accepted answers are pinned and earn a badge in the reply list.
- **Bookmark folders (F20).** Move a bookmark to a folder. The Bookmarks page
  gains a folder sidebar.

### Phase 3 outline: discovery

- **Repository topics (F4, F36).** When a post about a repository is
  published, `fetchRepoMeta` already reads GitHub. It also stores topics and
  language in `repoStats` and `repoTopics`. `/t/<topic>` lists top posts,
  active repositories and people. A Follow button writes `topicFollows`, which
  feeds _For you_.
- **Trending (F34).** An hourly cron recomputes `repoStats` from posts in the
  last 24 hours and 7 days, using decay-weighted engagement. Trending posts
  use an aggregate keyed by `[dayBucket, score]`. Explore gains _Trending on
  OpenHub_ above GitHub's new repositories.
- **Search (F35).** Search indexes on `posts.body`, with `repoKey` and `kind`
  as filter fields, and on `users.login`/`name`. Explore gets tabs for
  Repositories, Posts and People.
- **Filters and readable picks (F37, F40).** GitHub search qualifiers for
  language, stars and recently pushed. "Has discussion" intersects with
  `repoStats`. Readable picks run a daily cron over a curated query set,
  scored by size, README, tests and recency, and cached in `repoStats`.
- **Reader markers (F41).** `posts.by_repo_path` returns posts quoting the
  open file. At the same SHA, markers sit on the exact lines. At other SHAs
  they move to where the quoted lines are now, by matching text, or show as
  "from an older version". Clicking a marker opens a popover with the thread.
- **Repository hub (F39).** A Discussion tab on the repository with top
  posts, a `fileStats` heatmap in the file tree, followers and active people.
- **Profiles (F46) and suggestions (F5).** Profile editing, a pinned post, top
  languages from GitHub (cached daily), and tabs. Suggestions rank maintainers
  of repositories you read or follow, plus authors you like, minus people you
  already follow, mute or block.

### Phase 4 outline: rich posts and reach

- **Media (F9).** Uploads go to Convex file storage through an upload URL. A
  `posts.attachMedia` mutation checks `_storage` metadata (type, size: images
  ≤ 8 MB, video ≤ 50 MB and ≤ 60 s), and requires alt text. Images are shown
  in a grid with a lightbox. A daily cron deletes orphaned uploads.
- **Diff and suggestion posts (F12, F13).** The server fetches a compare or
  commit from GitHub, keeps the hunks for one file, and caps the size.
  Suggestions store the user's proposed code next to the verified original
  and render a side-by-side diff.
- **Drafts, scheduling, edit window (F14, F15).** Drafts save while you type.
  Scheduled posts use `scheduler.runAt` and re-verify sources at publish time.
  Edits within 10 minutes keep the previous text in `edits`.
- **Polls (F16).** Up to 4 options, closing at a set time, one vote per
  person, with counts kept by trigger.
- **Mentions, hashtags, writing aids (F17, F18).** The server parses text when
  a post is published. Mentions notify (respecting blocks), and hashtags
  write `postTags`. The composer gets a Preview tab and a ⌘K picker for
  quoting a file.
- **Sharing (F31, F32, F52).** Open Graph images via `next/og` for posts,
  snippets and collections. "Copy as image" uses the same renderer. An
  `/embed/...` route may be framed by other sites (only that route). RSS
  route handlers per user, repository and topic. A GitHub URL with
  `github.com` swapped for OpenHub's domain redirects to the reader. (A
  browser extension for GitHub was dropped in December 2026; see F52 in the
  roadmap.)

### Phase 5 outline: depth and retention

The issue-level plan is [`phase-5.md`](phase-5.md); it opens with 5.0,
fixes for what the Phase 4 performance work cost.

- **Feed tuning and views (F7, F25).** `feedPrefs` are applied in
  `filterVisible`. Views are counted from feed impressions (batched, once per
  session per post) in a sharded counter, and shown to the author only.
- **Change alerts (F29).** A daily cron, run through a workpool and batched per
  repository and branch, compares each saved snippet with the branch head. It
  records unchanged, changed (with a diff), moved or deleted, and notifies.
- **Original snippets (F30).** User-authored code, labelled "Not from a
  repository", ≤ 200 lines.
- **Tours (F38).** Collections with `isTour`, ordered files and notes, plus a
  guided reader mode that steps through them. Staff picks appear on Explore.
- **Reader tools (F42–F45).** File finder from the git trees API (recursive,
  cached by SHA). Symbol outline with a per-language regex first. History from
  the commits API by path. Blame through GitHub GraphQL with the server token.
  Branch and tag picker from the refs APIs.
- **Maintainer badges (F47).** At post time, check the author against the
  repository owner, public organisation membership and the top contributors,
  and cache the result in `repoRoles`, refreshed weekly.
- **Reading activity (F48).** Off by default. When on, the reader records
  repository and file visits in `readEvents`, and the profile shows recent
  reads. Suggestions (F5) use reads privately either way, and those can be
  cleared.
- **Watch alerts and digest (F50).** In-app notifications for new discussion
  on followed repositories, at most daily per repository. A weekly cron
  writes one "This week in repositories you follow" notification, linking
  to a digest page. No email (decided December 2026).

## Decisions (confirmed December 2026)

1. **Replies are posts** (X's model). A reply can be reacted to, quoted and
   reposted, and can carry code. Existing comments migrate in phase 0.
2. **Fan-out on write** for the Following feed.
3. **Reactions replace likes** (F23). Each person has at most one reaction per
   post, from a fixed set: like, TIL, bug?, clean, mind-blown. Every reaction
   counts as engagement. Existing likes migrate to the `like` reaction in
   phase 0, and the picker ships in phase 1.
4. **No email.** Watch alerts and the weekly digest are in-app only (F50).
5. **Original snippets** (F30) are allowed as clearly labelled, user-authored
   code, capped at 200 lines.
6. **Admins:** `ADMIN_GITHUB_LOGINS=7HR4IZ3` on the production Convex
   deployment. Admins appoint moderators in the admin page.
