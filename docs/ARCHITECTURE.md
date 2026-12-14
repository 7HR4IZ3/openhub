# Architecture

OpenHub v2 is a Next.js App Router app with a Convex backend. GitHub is the
source of truth for code. OpenHub stores only its own social data and the
small, pinned code excerpts that posts quote.

## The core loop

1. **Discover.** `/explore` searches GitHub, or opens a pasted GitHub link
   directly in the reader.
2. **Read.** `/repos/<owner>/<repo>/[tree|blob]/<ref>/<path>` renders the
   repository on the server. Every view resolves the ref to a commit SHA first,
   so what you read is pinned. The repository layout
   (`app/(reader)/repos/[owner]/[name]/layout.tsx`) holds the header and the
   file tree, so moving between folders and files only re-renders the content
   pane. The tree expands folders in place, loading each listing once from
   `/api/repos/<owner>/<repo>/contents`, a server route that calls GitHub.
3. **Select.** In a file, click a line number and shift-click to extend. The
   selection lives in the URL hash (`#L10-L24`).
4. **Post.** _Discuss_ opens `/compose` with the selection. The server shows
   the exact excerpt, and publishing re-fetches those lines from GitHub at the
   commit before storing them.
5. **Discuss.** Posts appear in the home feed, on the author's profile and in
   the repository's Discussion column, with reactions and threaded replies in
   real time.

## Directory map

| Path                             | What lives there                                                                                                                                                                                                                                                                                                                                                                                        |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app/(social)/`                  | Feed-style pages that share the three-column shell: home, explore, compose, post (with its reactions and quotes), profile, bookmarks, notifications, privacy settings                                                                                                                                                                                                                                   |
| `app/(reader)/repos/...`         | The code reader (wide shell, no right rail). The repository layout keeps the header and file tree; the page renders the path bar and content                                                                                                                                                                                                                                                            |
| `app/api/repos/.../contents`     | Folder listings for the file tree (public repositories only)                                                                                                                                                                                                                                                                                                                                            |
| `app/api/repos/.../files`        | Every file path at a commit, for Write's file picker (`getFileList`: the git trees API, recursive, at most 20,000)                                                                                                                                                                                                                                                                                      |
| `app/api/repos/.../refs`         | Branches and tags of a public repository, for Compare suggestions and the reader's ref picker                                                                                                                                                                                                                                                                                                           |
| `app/api/repos/.../lines`        | A tour step's lines (`?path&sha&start&end`) for unfolding it on the tour's page, or a pasted link's (`ref` instead of `sha`, resolved to its head, cached a minute) for "Add a step"'s preview: private repositories refused, at most 200 lines of a range or the first 60 of a file (`stepExcerpt`), cached an hour                                                                                                                                                                                         |
| `app/api/repos/.../file`         | One file's text at a commit (`?path&ref`), for the composer's code field: private repositories refused, first 3,000 lines                                                                                                                                                                                                                                                                               |
| `app/api/repo-search`            | Public repositories matching a typed name, for Compare and the file picker                                                                                                                                                                                                                                                                                                                              |
| `app/auth/*`                     | Convex Auth route handlers (sign-in proxy, refresh, sign-out)                                                                                                                                                                                                                                                                                                                                           |
| `app/signin`                     | GitHub sign-in page                                                                                                                                                                                                                                                                                                                                                                                     |
| `components/shell`               | Navigation, account menu, page frame                                                                                                                                                                                                                                                                                                                                                                    |
| `components/posts`               | Post card (feed, detail, ancestor and reply variants), quoted post card, source card, composer, replies, feed list, quotes list                                                                                                                                                                                                                                                                         |
| `components/reader`              | Repo header, file tree (sidebar and phone drawer), file list, code viewer, README renderer                                                                                                                                                                                                                                                                                                              |
| `lib/github.ts`                  | Server-only GitHub REST adapter (`import "server-only"`)                                                                                                                                                                                                                                                                                                                                                |
| `lib/highlight.ts`               | Server-side Shiki highlighting for the reader                                                                                                                                                                                                                                                                                                                                                           |
| `lib/source.ts`                  | Pure helpers shared by Next.js and Convex: line ranges, path safety, URL building, language detection                                                                                                                                                                                                                                                                                                   |
| `components/settings`            | `/settings/profile` (Edit profile) and `/settings/privacy`: blocked accounts and mutes                                                                                                                                                                                                                                                                                                                  |
| `components/moderation`          | The report dialog and `/admin/reports` (queue and log)                                                                                                                                                                                                                                                                                                                                                  |
| `convex/`                        | Schema, auth, posts, reactions, users, `privacy.ts` (blocks and mutes), `reports.ts` and `moderation.ts`. `functions.ts` (the wrapped `mutation`), `triggers.ts`, `visibility.ts`, `guards.ts` (sign-in, suspension, roles), `limits.ts` (rate limits), `quote.ts` (every code fetch), `bookmarks.ts` (folders), `snippets.ts` (the library), `collections.ts`, `pools.ts` (workpools), `migrations.ts` |
| `app/[owner]/[repo]/[[...rest]]` | The GitHub URL swap: redirects a GitHub path on OpenHub's domain to the reader (`swapTarget` in `lib/source.ts`)                                                                                                                                                                                                                                                                                        |
| `app/welcome`                    | The landing page; `components/landing` holds its pieces and `lib/landing.ts` its pure helpers                                                                                                                                                                                                                                                                                                           |
| `proxy.ts`                       | Refreshes the session before each request; keeps signed-out users off `/compose`, `/bookmarks`, `/snippets` and the other private pages                                                                                                                                                                                                                                                                 |

## Data model (Convex)

- `users`: `githubId`, `login`, `name`, `avatarUrl`, `role`
  (`user | moderator | admin`), `suspendedAt`. Created by the Convex Auth
  GitHub method and refreshed on every sign-in. `githubFindable` (F55)
  opts out of being found by people who follow them on GitHub.
- `releases` (F55): the latest stable release of each followed
  repository (tag, name, link, date, previous tag) and when it was read.
  Index `by_repo`.
- `githubImports` (F55): per person, the members they follow on GitHub
  (`following`), the public repositories they starred (`starred`), when
  GitHub was read (`checkedAt`) and whether the home
  card was closed (`dismissedAt`). Index `by_user`.
- `posts`: top-level posts and replies (`isReply`, `replyToId`, `rootId`),
  `body`, `sources` (pinned excerpts), `repoKey`, `quoteOfId`, and
  denormalised counts: `reactionCounts`, `reactionTotal`, `replyCount`,
  `repostCount`, `quoteCount`, `bookmarkCount`. `removedAt` and
  `removedReason` mark a tombstone. `editedAt` and `edits` (the earlier
  texts, at most 5) record edits: `posts.edit` lets the author change the
  text, never the code, for 10 minutes, updates `searchText`, and the
  posts trigger notifies only logins the old text didn't mention.
  Indexes: `by_top_level`,
  `by_author_kind`, `by_repo_kind` (each with `isReply`, so lists skip
  replies), `by_reply_to`, `by_root`, `by_quote_of`, `by_root_thread`.
  - **Threads:** a reply continues its author's thread when they wrote the
    post it answers and that post is the top-level post (with no
    continuations yet) or the last continuation. `insertPost` numbers it
    (`threadIndex` 1, 2, 3…) and the trigger keeps the top-level post's
    `threadCount`, also for held posts, so numbers stay 1…n. At most 25
    posts per thread. `posts.publishThread` fetches every part's code first
    and inserts the chain in one mutation (`insertThread`), each part
    spending the post limit, so a thread is published whole or not at all.
    Each part (`vThreadPart`) carries what a single post can: code, a
    change, images or a video, or a poll with option code. `checkPartRefs`
    checks every part before anything is fetched (a part has a poll or
    images, code or a change, never both); the action then fetches all
    parts' code in one `fetchSources` call and each part's change, and
    splits the result back per part.
    `posts.thread` reads the continuations through `by_root_thread`, and
    `posts.replies` leaves the first one out, since the thread shows it.
  - **Line comments:** a text reply can carry an `anchor` (`sourceIndex`,
    `startLine`, `endLine`), checked against the parent's excerpt. The
    trigger keeps the parent's `anchorCounts`, one entry per range with
    comments, at most 50 ranges (more comments are saved and listed, but
    their range gets no count). `posts.repliesAt` lists one range's
    comments through `by_anchor`. A reply's view carries `anchorExcerpt`,
    the lines cut from the parent's stored code, so showing them needs no
    fetch.
  - **Questions:** `kind: "question"` on a top-level post (the first part
    of a thread). `posts.acceptAnswer` lets the asker accept a direct reply
    by someone else that they can see, replace it, or take it back
    (`acceptedReplyId`); the reply's author gets one `answer` notification
    per reply. The posts trigger clears `acceptedReplyId` when that reply is
    deleted or removed. `posts.questionsByRepo` reads `by_repo_post_kind`.
- **Suggested changes:** a post's source can carry `proposed`, the author's
  replacement for the quoted lines. The original is fetched by the server
  like any excerpt; `checkProposal` (`convex/quote.ts`) limits the proposal
  to 200 lines and 12,000 characters and refuses one that changes nothing.
  It is always shown as a diff labelled as a suggestion (`diffLines` in
  `lib/source.ts`), and saving the code to a library keeps only the
  repository's lines. Line comments and reader markers use the original
  lines.
- **Images:** files live in Convex storage. `uploads` records each upload's
  owner and, once published, its post (`by_storage`, `by_post ["postId",
"createdAt"]`). `checkImages` (`convex/media.ts`) runs inside the post's
  mutation: at most four, each the author's own unused upload, PNG, JPEG,
  GIF or WebP per the `_storage` system table, at most 8 MB. Images have no
  captions. `posts.images` keeps storage ids;
  views turn them into URLs (`ctx.storage.getUrl`), and a removed post's
  view has none. `deleteChildren` and an author's delete remove the files;
  the `media.cleanup` cron deletes uploads still unused after a day. A
  storage URL works for anyone who has it, so a held post's images can be
  opened by URL even though the post isn't listed.
- **Video** (F9): `posts.images` holds a post's media, so a video is one
  entry with `durationMs`. `media.register` also accepts MP4 and WebM up to
  50 MB; `checkImages` allows a video only as the post's only entry, and
  only with a stated length of at most 60 seconds. Convex can't read a
  video's length, so Write reads it from the file (`loadedmetadata`) and the
  server trusts that figure (rounded; half a second of slack). Views give
  each entry `durationMs` (null for an image). Deleting a post deletes its
  video like its images, and unused uploads are cleaned up the same way.
- **Diff posts:** `posts.diff` holds one file of a commit or comparison:
  owner, repo, `baseSha` (null for a commit), `headSha`, an optional `fork`
  (the head's repository when it is a fork), `path`, the `patch` and `+/−`
  counts. A fork's head is passed to GitHub's compare API as
  `fork-owner:sha` (or `fork-owner:fork-repo:sha` for a renamed fork), and
  both repositories must be public. The compose page pins a pasted commit or compare
  link to full SHAs (`getChange` in `lib/github.ts`) and lists its files.
  Write carries a part's change as `?change=&file=` for the first part and
  `?change1=&file1=`… for later ones (`changeParam`, `fileParam`).
  Publishing sends only the coordinates; `fetchDiff` (`convex/quote.ts`)
  fetches the compare or commit API again (`fetchChangedFile` in
  `convex/github.ts`), refuses private repositories, a file without a patch
  and a patch over 300 lines, and spends the same fetch limit as code. The
  post's repository tags and `repoKey` come from the change; search indexes
  its path. A removed post's view drops the diff.
- **Your own code (F30):** `posts.original` holds `{title, language, code}`
  for code that isn't from a repository. It is the one excerpt the server
  doesn't fetch, because it is the author's own text: `cleanOriginal`
  (`convex/model.ts`) normalizes it and checks it with `originalProblem`
  (`lib/source.ts`: 200 lines, the post code limit in characters, a title of
  80, a language from `ORIGINAL_LANGUAGES`). A post or thread part has its
  own code or a repository's (code, a change or option code), never both, so
  it creates no `codeRefs`, no repository tags and no `repoKey`; search
  indexes the title. Every renderer labels it "Not from a repository"
  (`ORIGINAL_LABEL`): the card, embeds, share images and the RSS feed.
  An uploaded file is read in the browser (`originalFromFile`: name as
  title, language from the extension, text only, 256 KB at most) and is
  then the same typed text, checked by the same limits; nothing is stored
  but the code.
  Write keeps it in the tab's draft (`sessionStorage`), not in the server
  draft, whose address holds coordinates only; scheduled posts carry it.
- `drafts`: Write's drafts on the server (`by_user ["userId", "updatedAt"]`),
  at most 20 per person; saving a new one past that deletes the oldest.
  Write saves the open draft a second after typing stops (`drafts.save`,
  which keeps its id in the tab copy) and deletes it once the post is out.
  Like the tab copy, a draft holds text and code coordinates only.
- `scheduledPosts`: posts and threads to publish later, up to 10 pending per
  person, from 5 minutes to 30 days ahead. `scheduledPosts.create` checks
  the text and coordinates and schedules `scheduledPosts.run` at `runAt`.
  Each scheduled part can hold a change and a poll (`scheduledPosts.parts[]`
  `diff` and `poll`); images can't be scheduled.
  That action publishes through `publishAs` or `publishThreadAs` in
  `convex/posts.ts`, the same path as Write, so the code is fetched then and
  limits and suspension are checked then. A published row is deleted; a
  failure stays as `status: "failed"` with its error until dismissed.
  Cancelling cancels the scheduled function and deletes the row.
- `pollVotes`: one per person per poll (`by_post_user`), never changed.
  A post's `poll` holds its options with their counts, `total`, `closesAt`
  and `closed`; the `pollVotes` trigger keeps the counts, and
  `polls.close`, scheduled at `closesAt` when the post is made, sets
  `closed` so open pages show the results. `polls.vote` refuses the author,
  held, removed and hidden posts, closed polls and second votes. The view
  (`PostView.poll`) gives each count as null until the viewer has voted,
  the poll has closed, or the viewer wrote it. A top-level post that isn't a
  question, or a continuation of your own thread, can carry a poll (2–4 options of up to 50
  characters; 1 hour, 1, 3 or 7 days: `cleanPoll` in `convex/model.ts`).
  An option can carry `source`, an excerpt fetched by `publishAs` with the
  post's own code (`PollInput.sources` holds the coordinates, by option),
  sharing its 4 excerpts and 200 lines; Write pins them as `?o0=`…`?o3=`,
  and a later part's as `?p1o0=`… (`optionParam`).
- `reactions`: one per person per post, with a `kind`. `social.react`
  accepts `like` (love), `til` (idea) and `bug` (`OFFERED_REACTIONS`);
  `clean` and `wow` stay valid in the schema for older reactions.
- `follows`: `followerId`, `followeeId` (`by_follower`, `by_followee`,
  `by_pair`). The trigger keeps `users.followerCount` and `followingCount`.
- `repoFollows` (`userId`, `repoKey`; `by_user`, `by_repo`, `by_pair`) and
  `repoStats` (one row per followed repository: display owner and name, and
  `followerCount`, kept by the trigger). The first follow of a repository
  asks GitHub that it is public; later follows trust the `repoStats` row.
- `feedItems`: each reader's Following feed, written ahead. One row per
  reader and post, with `reason` (`author`, `repo`, `repost` or `tag`), the
  actor, repository or tag it came through, and `at` (the post's time).
  Indexes: `by_owner` (`ownerId`, `at`) for reading, `by_owner_post` for
  de-duplication, `by_owner_actor`, `by_owner_repo` and `by_owner_tag` for
  unfollows, `by_post_reason_actor` for deletes and for undoing a repost.
- **Explore filters:** the Repositories tab reads `lang`, `stars`,
  `active`, `discussed` and `sort` from the URL (`parseRepoFilters`) and
  turns them into GitHub search qualifiers and a sort
  (`repoSearchQuery`, both in `lib/source.ts`); a qualifier of the same
  kind typed in the box gives way to the filter. `repos.discussed` counts
  posts for a results page (one `posts.by_repo_kind` read per repository,
  at most 20, counted to 100), which the page shows and the Discussed
  filter applies.
- **Suggested people** (`convex/people.ts`): `people.suggested` computes
  "Who to read" on read from bounded indexed reads (followed repositories'
  maintainers and posters, followed tags' posters, the viewer's recent
  reactions and replies), ranks by weighted reasons, then skips people the
  viewer follows, dismissed (`suggestionDismissals`, `by_pair`), blocks
  either way, mutes, and suspended accounts. No cron, nothing stored but
  dismissals.
- `tagFollows` (`userId`, `tag`; `by_user`, `by_tag`, `by_pair`): the
  topics (`t:`) and languages (`l:`) a person follows, at most 100.
  `tagStats` holds each followed tag's `followerCount`, kept by the
  trigger. Functions are in `convex/tags.ts`.
- `reposts`: one per person per post (`by_user`, `by_post`, `by_pair`). The
  trigger keeps `posts.repostCount`. A quote post is an ordinary post with
  `quoteOfId` set; the trigger keeps the quoted post's `quoteCount`.
- `blocks` (`blockerId`, `blockedId`; `by_blocker`, `by_blocked`,
  `by_pair`) and `mutes` (`userId`, `kind` of `user`, `repo` or `word`,
  `value`; `by_user_kind_value`). See visibility below.
- `reports` (`reporterId` or null for automatic, `target` `{ kind, id }`,
  `reason`, `note`, `status`, `lead`, `resolution`, `resolvedBy`,
  `resolvedAt`; `by_status`, `by_target` on `target.id`,
  `by_reporter_target`) and `modActions` (`moderatorId`, `action`,
  `target`, `note`; `by_target`). See trust boundaries below.
- `bookmarks`: private saves (`by_user`, `by_pair`, `by_post`,
  `by_user_folder`), each optionally in one of the person's
  `bookmarkFolders` (`by_user`, `by_user_name` on the lowercased name; at
  most 50, names up to 40 characters and unique per person). The trigger
  keeps `posts.bookmarkCount`, which only feeds ranking, and each folder's
  `count`, including when a bookmark moves. Deleting a folder deletes only
  the folder; a `fanoutPool` job (`bookmarks.emptyFolder`) then moves its
  bookmarks out 200 at a time. Folder functions live in `convex/bookmarks.ts`.
- `notifications`: one row per group (`groupKey` is `kind:postId`, or
  `follow:<day>`), with the latest three actors, a count, `latestAt` and
  `readAt`. Alerts from OpenHub (`SYSTEM_KINDS`, such as `code_changed`
  with its `snippetId` and `groupKey` `code:<snippetId>`) have no actors and
  are dropped from the list when what they are about is gone. `inboxes` holds each user's unread count, apart from `users`, so
  a busy inbox doesn't re-run every query that shows that user.
- `snippetChecks` (F29): one row per checked snippet (`by_snippet`): the
  branch, the head it was compared with, the status (`same`, `changed`,
  `moved`, `deleted`, `unavailable`) and the lines there now. The daily
  cron `codeChecks.run` pages through every snippet, takes each person's
  newest 500, groups them by repository and branch (oldest check first) and
  makes at most 200 GitHub calls, with the server token: the repository
  (`fetchRepoState`; private or gone is "unavailable", never asked about
  again), the branch head (`fetchBranchHead`; a deleted branch falls back
  to the default branch), and each file only when the head has moved since
  the snippet's commit and its last check. Files come from
  raw.githubusercontent.com, so only public code is read. `checkLines`
  (`lib/code-check.ts`) compares: the saved block found unchanged is
  "same" or "moved"; otherwise the current lines are found by the saved
  first and last lines, or read from the same place. `shouldAlert` sends one
  notification per change (a new status, or new current lines), through
  `notifySystem` (`convex/notify.ts`), which skips kinds in `users.alertsOff`.
  "Save at" (`codeChecks.resave`) fetches the current lines at the checked
  commit through `fetchSources`; replacing or deleting a snippet deletes its
  check. It is one action, not a workpool task per group: 200 calls fit
  well inside an action's time.
- Watch alerts and the digest (F50): in the fan-out job's repository stage
  (`convex/fanout.ts`), each follower also gets `watchAlert`
  (`convex/notify.ts`): grouped as `watch:<repoKey>:<day>`, so a day's
  posts about one repository are one notification whose count grows
  (`accumulate` adds to the count without bringing it back to the top or
  marking it unread again). It skips your own posts, held posts, a muted
  repository or author, and anyone with watch alerts off. The Monday cron
  `digest.start` walks every person 25 at a time (`digest.sendBatch`, each
  scheduling the next) and sends `digest:<week>` to those whose followed
  repositories (30) or tags (30) had a top-level post by someone else that
  week. `digest.get` builds the page live with the reader's rules (blocks,
  mutes, held and removed posts): for each follow it reads up to 50 posts of
  the week (`posts.by_repo_kind`, `postTags.by_tag`), ranks them by
  `engagement` and keeps three. Weeks are ISO weeks in UTC (`lib/digest.ts`).
- `snippets`: each person's private library of excerpts (`by_owner`,
  `by_owner_repo`, and `by_owner_lines` on the commit, path and range, so
  saving the same lines twice returns the first). `snippets.save` and
  `reslice` are actions that fetch through `fetchSources` and spend the
  `snippet` limit (300 a day) on insert; `fork` copies one source of a post
  the owner can see, with `forkOf` naming the post, the source and its
  author for the credit; `forkItem` does the same for a snippet in a
  collection the viewer can see. `note` is private Markdown of at most 2,000
  characters. Only the owner can read or change a snippet, and others only
  ever see its code through a collection, never its note. Deleting a
  snippet deletes its collection items.
- `collections` (`by_owner`, `by_owner_slug`, `by_owner_listed`) and
  `collectionItems` (`by_collection_position`, `by_collection_item`,
  `by_item`): ordered lists of the owner's snippets and posts they can see,
  each item with a public note of up to 500 characters. At most 100
  collections a person and 500 items each; titles up to 80 characters and
  descriptions up to 500. The slug comes from the first title and is
  unique per owner. `listed` (public, not removed, not held) is kept on
  every write. `canSeeCollection` in `visibility.ts` lets the owner see
  their own and anyone else only a listed one whose owner isn't suspended,
  with no block either way; post items still go through `toVisibleViews`
  and show as unavailable otherwise. Items are ordered by a number:
  appending adds 1,024, a move takes the midpoint of its new neighbours, and
  a gap under 10⁻⁶ renumbers the collection inside the move. A trigger keeps
  `itemCount`; deleting a collection removes its items 200 at a time in a
  `fanoutPool` job.
- **Profiles** (`convex/users.ts`): `users.bio` (≤160 characters, one
  line), `users.website` (normalised to `https://` by `normalizeWebsite`
  in `lib/source.ts`) and `users.pinnedPostId`, set by `updateProfile` and
  `pin`. A pin is your own top-level post; `users.profile` returns it as a
  view, or null once removed or held, and every view carries `pinned`.
  `posts.repliesByAuthor` lists replies through `by_author_kind`.
  `posts.liked` lists the posts a person loved (`reactions.by_user_kind`,
  `kind: "like"`, newest first) through `toVisibleViews`: to themselves
  always, to others only when `users.likesPublic` is true, and never
  across a block or for a suspended account. `users.showLanguages` (shown
  when unset) and `likesPublic` (private when unset) are set by
  `updateProfile` from `/settings/profile`. Top languages aren't stored: `ProfilePage`
  (`components/people/profile-page.tsx`) asks GitHub on the Next.js server
  (`getUserLanguages` in `lib/github.ts`, the account's own public
  repositories, cached a day; `topLanguages` in `lib/source.ts`) and
  streams the chips into the client profile.
- **Search** (`convex/search.ts`): `posts.searchText` (the body, each
  source's owner, repo and path; written on insert, `postSearchText` in
  `lib/source.ts`) and `users.searchText` (login and name, written at
  sign-in) each have a `search_text` search index. `search.posts`
  paginates by relevance and passes results through `toVisibleViews`;
  `search.people` returns up to 20, leaving out suspended accounts and
  blocked pairs. The `postsSearchText` and `usersSearchText` migrations
  fill older rows.
- **Code references** (`convex/codeRefs.ts`): `codeRefs` has one row per
  source of each post (`repoKey`, `path`, `commitSha`, `startLine`,
  `endLine`, `postId`), indexed `by_file` and `by_post`. The posts trigger
  writes them on insert (`addCodeRefs`) and deletes them with the post
  (`deleteCodeRefs`); migration `codeRefsBackfill` fills older posts.
  `codeRefs.forFile` reads the newest 200 refs to a file, keeps the posts
  the viewer can see (`toVisibleViews`), and returns the ranges quoted at
  the commit being read (`marks`) and the posts, each flagged `atCommit`.
  Ranges at other commits are listed but not marked, since lines move.
- **Repository hub** (`convex/repoStats.ts`): `fileStats { repoKey,
path, posts }` (`by_file`, `by_repo_posts`) and `repoPeople { repoKey,
userId, posts, lastAt }` (`by_pair`, `by_repo_posts`), kept by the
  posts trigger: a post counts while neither held nor removed, once per
  file it quotes, and a row goes at 0. `repos.fileHeat` reads the 500
  most-discussed files (the client sums folders with `heatByPath`);
  `repos.people` and `repos.followers` page `repoPeople` and
  `repoFollows`, leaving out suspended people and blocks either way.
  `posts.topByRepo` ranks the last 200 top-level posts by engagement.
  Migrations `fileStats` and `repoPeople` recount from `codeRefs` and
  posts.
- **Tags** (`convex/tags.ts`, `convex/tagWrite.ts`): `fetchSources` saves
  each public repository's GitHub topics and primary language in
  `repoTags` (as `t:<topic>` and `l:<language>`, lowercased, the language
  first, at most 10; `repoTagsFrom` in `lib/source.ts`). The posts trigger
  then copies the first repository's tags onto a new top-level post as
  `postTags { tag, postId, at }` (`at` is the post's time; indexes
  `by_tag ["tag", "at"]` and `by_post`) and deletes them with the post.
  The post's `#hashtags` follow as `t:<topic>` (`postTagsFrom`, 10 tags in
  all), so a text post can be tagged too; an edit rewrites the post's tags.
  Replies aren't tagged. `tags.posts` lists a tag's posts newest first
  through `toVisibleViews`; `tags.summary` counts the last 30 days (up to
  1,000); `tags.forPost` gives a post's chips. `tags.backfill`, run once by
  hand, fetches each quoted repository's metadata once and re-tags its
  posts. `tagWrite.ts` holds the trigger's helpers so the trigger doesn't
  import the wrapped mutations (a cycle).
- `likes` and `comments`: the v2 tables, emptied by the v3 migrations and
  then dropped. Until then, v3 fields on `posts` are optional and reads
  accept both shapes.

A source is the pinned excerpt: provider, owner, repo, full commit SHA, the ref
the author was reading, path, start and end line, language, the code text and
the SPDX license. Every excerpt is fetched by `fetchSources` in
`convex/quote.ts`, which the publishing actions call with coordinates only
(`vSourceRef`). It checks every ref first, spends the `fetch` rate limit
(one unit per distinct file, before GitHub is called, and refusing suspended
accounts), then fetches each file and each repository's metadata once.

A post holds up to four sources, 200 lines and 24,000 characters of code in
total (`MAX_POST_*` in `lib/source.ts`), possibly from different
repositories. `posts.publish` takes a list of refs; `publishWithSource` is the
one-range form older pages call. The first source's repository is the
post's `repoKey`, which decides the repository discussion it appears in and
the repository fan-out. Write carries its sources in repeated `?s=`
parameters (`formatSourceParam`, `parseSourceParam`, `composeSearch`), pinned
to commits once the page has resolved them, and keeps the text in
`sessionStorage` (`components/posts/draft.ts`) while code is added from the
reader or by link. The previews on Write are fetched by the Next.js server
for display only; publishing sends coordinates and Convex fetches again.

Write's file picker (F18, `components/posts/file-picker.tsx`) lists a
repository's files through `/api/repos/<owner>/<repo>/files?ref=`, which
refuses private repositories (`getRepo`), pins the ref (or the default
branch) to a commit and caches the listing by SHA; the browser keeps each
listing for the tab. `rankPaths` (`lib/source.ts`) filters it. Choosing a
file sets `picking` on the tab's draft and opens the reader at the same
commit, whose selection toolbar then offers "Add to post" even before the
draft has code; Write clears the flag when it saves the draft again.

The composer's code field (`components/posts/code-field.tsx`) reads one
value with `parseCodeInput` (`lib/source.ts`): `owner/repo[@ref][/path][:a-b]`
or a GitHub link. It lists files through the same `/files` route and loads
the chosen file through `/api/repos/<owner>/<repo>/file?path=&ref=`, which
refuses private repositories, pins the ref to a commit and returns the text
for display only. Adding the range keeps the commit; publishing still sends
coordinates, and Convex fetches the excerpt again. Write uses the same field for a
part's code, a poll option's code and the change panel's Edit tab: the
chosen range becomes a `SourceParam` pinned to that commit
(`sourceParamFrom`) and goes into Write's address, so the page fetches the
preview again on the server; Edit sends a GitHub link at the commit with
`edit=1`. Write's suggestion editor (`components/posts/code-editor.tsx`) is a
transparent textarea over coloured lines, so typing, undo and phone
keyboards are the browser's own; no editor library or Shiki ships to the
browser. Colour comes from `/api/highlight` 300ms after typing stops and is
kept per line text, so only lines it hasn't seen show plain meanwhile.
Indent, outdent and Enter are pure edits in `lib/code-edit.ts`, applied
through `execCommand("insertText")` so Undo takes them back.
`PollFields` takes the field as a render prop, so the post card's
bundle (which shows polls) doesn't carry it.

The reader's outline (F43) is computed on the server: the file page calls
`outlineSymbols(text, language)` from `lib/outline.ts` and passes the
symbols to `CodeViewer`, so the browser gets a short list and no parser.
It works line by line with regular expressions per language (TypeScript
and JavaScript, Python, Go, Rust, Java, Ruby): a symbol counts only at the
top level or at the first indent inside a container (a class, interface,
enum, impl, trait or module), so bodies, nested functions, comments and
Python docstrings are skipped. At most 500 symbols. It is a guide, not a
parser: unusual formatting can hide a symbol, never invent a line.

History and blame (F44) come from two same-origin routes, so the browser
never calls GitHub: `/api/repos/<o>/<r>/history?sha=&path=&page=` lists
the file's commits from a full SHA back (`getFileHistory`, the commits API
with `path`, 30 a page), and `/api/repos/<o>/<r>/blame?sha=&path=&start=&end=`
returns the commits behind those lines (at most 120). Blame uses GitHub's
GraphQL `blame` through `getBlame`, which posts with the server token or
the person's own (GraphQL refuses anonymous calls) and refuses a private
repository; `blameForLines` in `lib/history.ts` clips the ranges to the
selection, merges them per commit and sorts newest first. Both routes check
the repository with `getRepo` first, and both answers are cached, since a
commit's history and blame never change. "Post this change" opens Write
with `change=<owner>/<repo>/<sha>` and `file`, the existing diff-post path,
so the diff is fetched again at the pinned SHA when publishing.

The reader's compare view is a mode of the reader page
(`/repos/<o>/<r>/compare/<base>...<head>`, `compareUrl` / `parseCompareSpec`):
the server resolves both ends with `getChange` (public repositories only,
the fork's included) and sends the files' patches to `CompareFiles`. A
selection of rows (`patchRows`: every diff line but the hunk headers) opens
Write with `change`, `file` and `section=4-8`. Write's page cuts the
preview with `slicePatch`, and when publishing `fetchDiff` fetches the full
patch again at the pinned SHAs and cuts it the same way, so the browser
never supplies diff text. The post stores the cut patch, its own `+n −m`
and `section`; the 300-line limit applies to the section, so a part of a
longer change can be posted. Selection rules for the reader and the
compare view are one pure function, `nextSelection`.

An excerpt can hold up to `MAX_RANGES` (6) ranges of one file
(`ranges` on `vPostSource`, `vSourceRef` and the scheduled ref). Its
`startLine`–`endLine` is their span, and `code` holds only the ranges'
lines, one after another; `segmentsOf` splits it back and `rangesOf`
treats a one-range excerpt the same way. `fetchSources` fetches the file
at the pinned SHA and cuts each range itself (`rangesProblem` checks them:
sorted, apart, 150 lines in all), so the browser never supplies the code.
In Write's address the start field becomes `4-7,15-19` (`formatSourceParam`).
The reader's marks get one `codeRefs` row per range; a line comment must sit
inside one range. The lines between ranges are fetched on demand through
the file route at the excerpt's commit (`loadFile`), so files past its
3,000-line cap can't reveal them. Copy as image draws every range with a gap
row (`withGaps`); the share card and quoted posts show the first range; the
embed shows all of them uncoloured.

Suggestions in Write's Compare form and the file picker
(`components/posts/github-suggest.ts`) come from two routes:
`/api/repo-search?q=` (`suggestRepos`: GitHub's repository search on names,
`owner/` narrowing to one owner, most starred first, public only) and
`/api/repos/<owner>/<repo>/refs` (`getRefs`: one page of branches and of
tags, after `getRepo` refuses private repositories). Typing is debounced,
answers are kept for the tab, and `rankRefs` (`lib/source.ts`) orders the
names. Search has its own, lower GitHub rate limit; when it is reached the
list is simply empty.

### Writes and triggers

Every mutation is defined with `mutation` or `internalMutation` from
`convex/functions.ts`, which wraps the database with convex-helpers
`Triggers`. ESLint rejects the raw imports from `_generated/server`. The
triggers in `convex/triggers.ts` run in the same transaction as the write:

- a reply changes its parent's `replyCount`; a deleted reply that leaves a
  tombstone with no replies deletes the tombstone too;
- a reaction changes its post's `reactionCounts` and `reactionTotal`;
- a quote post changes the quoted post's `quoteCount`, and a repost its
  `repostCount`;
- a new top-level post goes into its author's own Following feed and is
  enqueued on the `fanout` workpool (`convex/fanout.ts`), which adds it to
  the feed of each follower of the author, then of each follower of its
  repository, then of each follower of each of its tags, 200 readers per
  job, skipping readers who already have it;
- a repost goes into the reposter's own Following feed and is enqueued
  as `fanout.fanOutRepost`, which adds it to each of the reposter's
  followers' feeds (reason `repost`, at the time of the repost), skipping
  readers who already have the post. Undoing it enqueues
  `fanout.removeRepost`, which deletes those items, but turns them back
  into `author` or `repo` items for readers who follow the post's author or
  repository. Both jobs stop early if the repost was undone (or redone)
  since;
- following a person, a repository or a tag backfills their 20 latest
  posts; unfollowing removes what came through them, in batches (a tag's
  items stay, under another reason, when the reader still gets the post
  through its author, repository or another followed tag);
- a deleted post schedules removal of its reactions, bookmarks, reposts and
  feed items in batches;
- a follow changes both people's counts;
- new reactions, replies, reposts, quotes, follows and @mentions notify
  (`convex/notify.ts`), a repost or quote grouped by the original post,
  skipping your own actions, suspended actors, blocked pairs and accounts
  the recipient muted. Migrations run through
  `quietInternalMutation`, which keeps counts but sends nothing.

Notifications are grouped: a new event folds into the recipient's existing
group for the same kind and post, moves it to the top and marks it unread.
Unread groups are therefore always the newest, so "mark all read" walks from
the top and stops at the first read one.

Writes that add content pass `requireWriter` (`convex/guards.ts`), which
rejects signed-out and suspended users, and spend a named rate limit
(`convex/limits.ts`, `@convex-dev/rate-limiter`). Accounts younger than seven
days get stricter post, follow and fetch limits.

A daily cron (`convex/crons.ts`) prunes feed items older than 60 days.

**Trending** (`convex/trending.ts`) is the same for everyone. Every 30
minutes the `trending` cron runs `trending.refresh`, an action that pages
through up to 3,000 top-level posts from the last 7 days (`trending.scan`,
200 at a time, skipping removed and held posts and suspended authors) and
ranks them with the pure helpers in `convex/ranking.ts`: the top 30 posts
of the last 24 hours by `score` with no viewer signals, and the top 15
repositories over 7 days by posts plus their replies. `trending.replace`
swaps the stored rows of the `trending` table in one transaction.
`trending.get` reads them back through `toVisibleViews` in feed mode, so
the viewer's blocks and mutes apply, and drops muted repositories.

**Topic and language lists** (F36, `convex/tags.ts`) work the same way,
per tag. Hourly, the `topic and language lists` cron runs
`tags.refreshRanks`: it pages through up to 6,000 top-level posts from the
last 30 days (`tags.rankScan`, 200 at a time, keeping tagged posts and
skipping removed and held posts and suspended authors), and `tagRanks` in
`convex/ranking.ts` ranks the 300 busiest tags: the top 20 posts by
engagement / (age in days + 2), the top 10 repositories by posts plus
replies (`activeRepos`, shared with trending), and the top 10 people by
posts, then engagement. `tags.writeRanks` replaces 25 tags' rows of the
`tagRanks` table per mutation (index `by_tag_kind_rank`); rows stamped
before the run are then deleted 2,000 at a time (`tags.pruneRanks`, index
`by_at`), so a tag that leaves the window loses its lists. `tags.top`,
`tags.repos` and `tags.people` read them back with the viewer's rules:
posts through `toVisibleViews` in feed mode, muted repositories dropped,
and people through the repository hub's `personEntries` (no suspended
accounts, no blocks either way).

**Readable picks** (`convex/picks.ts`) are the same for everyone. Daily,
the `readable picks` cron runs `picks.refresh`: one GitHub search per
language in `PICK_LANGUAGES` and a root-folder read for the top 10 of
each (about 110 calls, server token), scored by `readableScore` in
`lib/source.ts`; `choosePicks` keeps the best 40, at most 6 per language.
`picks.replace` swaps them into `readablePicks` (indexes `by_repo`,
`by_hidden_rank`, `by_hidden_language_rank`) in one transaction, keeping
rows an admin hid (`picks.hide`). `picks.list` reads the shown rows by
rank, optionally for one language. Private repositories are skipped.

### Feeds

- **Following** (`feeds.following`): the reader's `feedItems`, newest first,
  paginated, each joined to its post through the visibility rules, with the
  reason, reposter and repository for the context line.
- **For you** (`feeds.forYou`): top-level posts from the last 72 hours (at
  most 300; the latest 300 of all time when fewer than 60 are that recent),
  ranked by `convex/ranking.ts`:

  ```
  score = (1 + reactions + 2·replies + 3·reposts + 2·quotes + bookmarks)
          / (ageHours + 2)^1.5
        × 1.6 if you follow the author
        × 1.4 if you follow its repository
        × 1.3 if you follow one of its topics or its language
        × 0.3 if you wrote it or already reacted
  ```

  The client sends `bucket`, the visit's start time rounded down to 10
  minutes, so the order doesn't shift while reading and the query result is
  shared, and raises `limit` (20 at a time, up to 100) as you scroll.

### Reads and visibility

Every query that returns posts goes through `toVisibleViews` in
`convex/visibility.ts`. Lists drop removed posts; threads show them as
tombstones. A suspended author's posts, and posts held for review, are
hidden from everyone but the author. A quote post carries a compact view of the post it quotes, built by
the same rules: a quoted post that is deleted, removed or hidden from the
viewer comes back as `{ available: false }` and shows as "This post is
unavailable". Each view also says whether the viewer reposted it. Blocks
are part of these rules: `ViewerRules` (`convex/visibility.ts`) caches one
viewer's lookups for a request, and `canSee` hides a post whose author
blocks the viewer or is blocked by them, in lists, threads and quote cards.
Every write that acts on a post (reply, quote, react, repost, bookmark)
checks `canSee` first, so a block stops all of them both ways.

Mutes apply only to the Home feeds (For you, Following and the global
feed, which pass `mode.feed`) and the notification list. They hide posts
by muted accounts, about muted repositories, or containing a muted word as
a whole word in any case (`matchesMutedWord` in `lib/source.ts`), and in
Following also reposts by muted accounts. For you filters candidates before
ranking, so a page is never short. Profiles, threads and a repository's own
discussion ignore mutes. Your own posts are never muted. Blocks and mutes
are read at query time, so changing them takes effect at once; fan-out
only skips blocked pairs, to keep feeds dense.

## Trust boundaries

- **Code can't be misquoted.** The publishing actions take only
  coordinates (repo, SHA, path, lines). `fetchSources` fetches each file
  from `raw.githubusercontent.com` at that SHA, slices the lines itself, and
  the result is stored. The client never supplies code text.
- **Quotes carry no code from the client.** A quote post stores only the
  quoted post's id. Its card is built at read time from the stored post,
  whose excerpt was itself fetched by the server, and the id is checked for
  visibility when the quote is written.
- **Private code can't be posted.** That raw URL serves only public
  repositories without credentials. The action also checks the repo's
  `private` flag when GitHub metadata is available.
- **People's own GitHub tokens, public data only.** Sign-in asks GitHub for
  `read:user` and `user:email` only. With `GITHUB_TOKEN_KEY` set, the sign-in
  page then sends the browser through GitHub's authorize page once more (same
  app and scopes, so no prompt) to `<CONVEX_SITE_URL>/oauth/connect/github`
  (`convex/http.ts`, `convex/githubTokens.ts`). The callback claims the
  pending row by its state hash, exchanges the code with PKCE, and keeps the
  token (`githubTokens`, encrypted, the user id as additional data) only if
  `/user` returns the signed-in account and `X-OAuth-Scopes` has nothing
  beyond those two scopes. Convex actions (`fetchSources`, `fetchDiff`,
  following a repository) call the API with it first (`githubApi` in
  `convex/github.ts`), and with `GITHUB_API_TOKEN` when GitHub rejects it
  (then it is deleted) or rate-limits it. Raw file fetches never carry a
  token. The Next.js server (`lib/github.ts`) uses `GITHUB_API_TOKEN` first,
  so the shared cache keeps working, and the person's token when that is
  rate-limited, or first for repository search (`callWithFallback` in
  `lib/github-fallback.ts`). It gets the token from
  `githubTokens.forServer`, which answers only with `OPENHUB_SERVER_SECRET`
  and the person's session (`lib/github-user.ts`). No token ever reaches a
  browser. The privacy page's GitHub tab connects or disconnects it;
  signing out disconnects it and asks GitHub to revoke it.
- **Authorization.** Every mutation resolves the user with `getAuthUserId`
  through `convex/guards.ts`. Suspended users can read, delete their own
  posts, and undo things (unfollow, undo a repost, block, mute), nothing
  else. Deleting checks authorship: a post with replies
  becomes a tombstone whose text and code are erased.
- **Roles.** `ADMIN_GITHUB_LOGINS` (Convex environment variable) promotes
  listed logins to admin at sign-in; it never demotes. `requireRole` guards
  every moderation query and mutation (`convex/moderation.ts`); the
  `/admin/reports` page only hides itself from others, the server refuses
  them. A moderator can't suspend another moderator or an admin; an admin
  can suspend moderators; nobody can suspend an admin or themselves.
- **Reports and moderation.** Anyone active can report a post, an
  account or a collection they can see (`reports.create`): a reason, an optional note of up to 500
  characters, one open report per reporter and target, 20 a day. Each
  target's first open report is its `lead`; the queue pages through leads
  (`by_status`) and gathers the rest by target (`by_target`). An action
  (`moderation.act`) closes all of a target's open reports at once and
  writes `modActions`: dismiss, remove a post or collection (kept, so it
  can be restored; its author sees "Removed by moderators"), approve a held
  post or collection, suspend an account (or a post's author or a
  collection's owner), restore, unsuspend. The log
  offers Restore or Unsuspend while an action is still in effect.
- **Held posts.** A post or reply from an account under 7 days old with
  more than 3 links (`countLinks` in `lib/source.ts`) is stored with
  `heldAt` and an automatic spam report. Only its author sees it, marked
  "Held for review". The posts trigger treats it as unpublished: no counts,
  notifications or fan-out until a moderator approves it, when the update
  from held to released runs them as if it had just been posted.
- **Held collections.** A public collection from an account under 7 days
  old whose description has more than 3 links gets `heldAt` and an
  automatic spam report, and stays unlisted until approved. The hold is
  recomputed on each edit.
- **Headers and redirects.** `next.config.ts` sends HSTS (two years, no
  subdomains), `X-Content-Type-Options: nosniff`,
  `Referrer-Policy: strict-origin-when-cross-origin` and a
  `Permissions-Policy` that turns off camera, microphone, location, payment
  and USB on every path; every path but `/embed/` also gets
  `frame-ancestors 'self'; base-uri 'self'; object-src 'none'` and
  `X-Frame-Options: SAMEORIGIN`. There is no script CSP yet: Next.js's inline
  scripts would need nonces on every page. After sign-in, `?next=` goes
  through `safeNextPath` (`lib/source.ts`), which keeps only same-site paths
  and refuses backslashes and control characters (`/\evil.example` would be
  `//evil.example` to a browser). The connect round trip also checks the
  return address against `SITE_URL` on the server.
- **GitHub paths.** `githubApi` (Convex) and `gh()` (Next.js) refuse a URL
  whose path has a `.` or `..` segment, raw or percent-encoded, or a
  backslash (`hasDotSegment`, `lib/source.ts`). The URL parser would resolve
  them, so an unchecked owner, repository or ref (a compare's base, say)
  could otherwise reach another API endpoint with the server's token.
- **Gist imports** spend the `fetch` limit, like quoting code: with no token
  of the person's own, the call uses the server's.
- **Reactors.** `social.reactors` lists no one for a post the viewer can't
  see (held, removed, a suspended or blocked author) and leaves out people
  either side blocks.
- **Tour steps re-check.** A file step asks `getRepo` before reading the
  file, so a repository that went private after the step was added shows
  "This file can't be shown here", whatever token the server holds.
- **Abuse.** Posts and replies are limited to 4,000 characters. Code excerpts are
  limited to 120 lines and 12,000 characters. Posting is limited to 30 an
  hour (10 for accounts under a week old); reactions, bookmarks and reposts
  share 300 an hour.

- **Tours (F38).** A tour is a collection with `isTour` (absent on older
  collections). Its items can also be file steps: `collectionItems.item`
  `{ kind: "file", step }` with the repository, a full commit SHA, the
  branch it came from, the path and an optional line range (`vFileStep`).
  `tours.addStep` (an action) reads a GitHub or reader link
  (`parseStepLink`, `lib/tours.ts`), spends the `fetch` limit, asks GitHub
  whether the repository is public, pins a branch or tag to its head, and
  fetches the file anonymously from raw.githubusercontent.com to prove it
  and the range exist; `tours.insertStep` then appends it. The first file
  step sets `tourRepo` (cleared when the last one is removed); others from
  another repository are refused. A tour's notes can be 2,000 characters.
  `tours.step` returns step _n_ in position order with the tour, or null if
  the viewer can't see it (`canSeeCollection`: private, held and removed
  tours are their owner's only). The page
  (`app/(reader)/u/[login]/c/[slug]/tour/[n]`, `components/tours/tour-step.tsx`)
  is a server component in the reader's wide frame: a file step is fetched
  at its SHA through `lib/github.ts` and shown in `CodeViewer` with its lines
  selected (`initialRanges`). `tours.step` also returns `outline`, one
  entry per step from the same `by_collection_position` read
  (`.take(MAX_COLLECTION_ITEMS)`): its kind, `stepLabel` for a file step
  (null for snippets and posts, so no other document is read) and
  `stepTitle(note)`, the note's first sentence without markdown marks,
  80 characters at most. The bar (`components/tours/tour-chrome.tsx`)
  draws the progress strip and the outline from it. Read steps are kept on
  the device only, in localStorage under `openhub:tour:<tourId>` as
  `<last>|<runs>` (`encodeTourProgress`/`decodeTourProgress`, which drop
  steps a tour no longer has); `useTourProgress` marks the open step.
  Swipes on the phone sheet go through `swipeDirection` (more than 60px
  sideways and 1.5 times the vertical movement); the code scrolls sideways
  under it, so only the sheet listens. "Show the lines" clears the address
  hash with `history.replaceState` and dispatches `hashchange`, so
  `CodeViewer` falls back to `initialRanges`, then centres the first line;
  the step's wrapper (`[data-tour-step]`) gets `data-pulse` for 1.5s, which
  `globals.css` turns into an inset-shadow pulse on the selected lines
  (the selection's background is `!important`, so it can't animate). On the tour's own page a file step's card
  unfolds its lines in place (`components/collections/step-code.tsx`): the
  first unfold asks `/api/repos/<owner>/<repo>/lines` for the step's range
  at its SHA (the route calls `getRepo`, so a repository gone private is
  refused), keeps the promise per tab, and colours the code through
  `/api/highlight` like any excerpt. Snippet steps already fold through
  `SourceCard`.
  The owner's editing (`ItemList`, shared with collections): dragging the
  handle uses pointer events with pointer capture and `touch-action: none`,
  so it works with touch; rows' middles are measured in page coordinates
  when the drag begins and `dropBefore` picks the landing place;
  `isSameSpot` skips moves that change nothing. The arrow keys on a
  focused handle and the menu's Move up/down do the same through
  `collections.moveItem`, which checks ownership. The list shows a move at
  once (`moveBefore`) until the query returns the new order, and announces
  it in a polite live region. "Add a step" previews a pasted link through
  the same `lines` route with `ref` instead of `sha` (the server resolves
  the branch to its head; cached a minute). "Pick lines in the reader"
  keeps the tour in `sessionStorage` (`components/tours/pick.ts`); the
  reader's toolbar then offers "Add to tour" for a single range in the
  tour's repository, which stores the reader's link for the tour's form and
  returns to the tour. Nothing is added until the owner submits the form,
  and `tours.addStep` checks the link as before. "Continue at step k" reads
  the progress kept by the step reader. `tours.forRepo` reads
  `collections.by_tour_repo` (`isTour`, `tourRepo.repoKey`, `listed`), and
  `tours.staffPicks` reads `by_staff_pick` (`isTour`, `listed`,
  `staffPickAt`), newest pick first. `tours.setStaffPick` is admin-only and
  takes only listed tours; a pick that is made private leaves Explore and
  comes back if it is made public again.
- **Tour library.** `collections.area` (optional; one of `TOUR_AREAS` in
  `lib/tours.ts`) files a tour under an area; `tours.setArea` is
  admin-only. `tours.library` is a paginated public query: with no area it
  reads `by_staff_pick` descending (picks in pick order, then every other
  listed tour, newest first), with an area `by_tour_area` (`isTour`,
  `listed`, `area`, `staffPickAt`); rows pass `canSeeCollection` like every
  tour list. `/explore/tours` (`app/(social)/explore/tours`) renders the
  chips on the server and `TourLibrary` pages through the query.
  The starting tours live in `convex/tourSeedData.ts`: fifty tours, each
  pinned to a full commit SHA with its ranges checked when written.
  `tourSeed.run` (an internal action the owner runs once) finds the account
  by login, skips a tour whose slug it already has, checks the repository is
  public (with the owner's token when they have one) and fetches every file
  at the SHA to check each range, then `tourSeed.insertTour` stores the tour
  public and listed with its area and steps. Every seeded tour gets a
  `staffPickAt` a second apart so the file's order holds; Explore shows the
  first twelve. Mentions in the notes notify nobody: they quote code, where
  `@` is a decorator. `StaffPickTours` (a sideways row of cards) is shared
  by Explore and the For you feed; the landing page's Tours section is
  static, read from `TOUR_SEED` on the server, and links each card to its
  area in the library, so it works before the seed has run. Every file is under the reader's 1 MB limit
  (`getContents`), which is why QuickJS's 2.2 MB `quickjs.c` was left out.
- **Maintainer badges (F47).** `repoRoles` keeps one row per repository
  and person (`by_pair`), with a role of `owner`, `member`, `contributor` or
  null, and `checkedAt` (`by_checked`). Publishing a post about a
  repository (the posts trigger's `publish`) calls `requestRoleCheck`
  (`convex/roleWrite.ts`, kept out of `roles.ts` because that module imports
  the trigger-wrapped mutations): unless the row was checked in the last 7
  days, it claims the row (sets `checkedAt`) and schedules `roles.check`.
  The action asks GitHub with the server token: the repository (private or
  missing → null; the owner's account id equal to the person's → owner),
  then for an organization `orgs/<org>/public_members/<login>` (204 →
  member), then `contributors?per_page=30` (their id listed → contributor).
  `decideRole` (`lib/roles.ts`) is the pure rule. A rate limit or 5xx keeps
  the last role and sets `checkedAt` so the pair is due an hour later. The
  daily `maintainer badges` cron (`roles.refresh`) re-checks up to 60 of
  the oldest rows past a week. `buildView` (`convex/visibility.ts`) reads
  the row for the post's `repoKey` and author (memoised per query) into
  `authorRole: { role, repo } | null`, so the badge only ever shows on posts
  about that repository; `repos.people` and `repos.followers` add `role`
  per person (tag lists pass none).
- **View counts (F25).** `components/posts/view-tracking.ts` watches each
  post card that isn't the reader's own: once it is at least half visible
  (or fills half the screen) for a second, its id joins a queue, once per
  browser tab session (`sessionStorage`, at most 2,000 ids). The queue goes
  to `POST /api/views` at most every 10 seconds, 50 ids at a time, and
  when the page is hidden or left (`keepalive`). The route
  (`app/api/views/route.ts`) only accepts this site's origin and always
  answers 204. Signed in, it calls `views.record` with the reader's Convex
  token, rate limited per person (`views`: 20 batches a minute). Signed out,
  it calls `views.recordAnonymous` with `OPENHUB_SERVER_SECRET` and a
  `visitor` that is a SHA-256 of the secret and the reader's address, so
  Convex never stores or sees the address itself; the same limit applies
  per visitor. Without the secret, signed-out views aren't counted. Each
  post's count lives in `@convex-dev/sharded-counter` (four shards, keyed by
  post id); removed and held posts and the author's own views don't count.
  `views.forPost` returns the count to the author and `null` to everyone
  else; it is not part of `PostView`, so embeds, share cards, RSS and
  search never carry it. A view is "seen in a feed or thread", not a unique
  reader: the same person counts again in a new tab session.

### Share cards and feeds

- **Share cards:** `opengraph-image.tsx` beside the post, profile and
  collection pages renders a PNG with `next/og` from `lib/og.tsx`. Each reads
  Convex with `fetchQuery` and no token, as a signed-out visitor, and falls
  back to a plain card for anything not public. Fonts come from
  `assets/fonts`.
- **RSS:** `app/rss/u/[login]`, `app/rss/t/[topic]` and
  `app/rss/r/[owner]/[repo]` are route handlers over the same public queries
  as their pages (`posts.byAuthor`, `tags.posts`, `posts.byRepo`), newest 30.
  `lib/rss.ts` drops removed and held posts again before writing the XML.
- Both are rendered per request (`force-dynamic`); the CDN may keep a feed
  for 10 minutes.
- **Snippet images** (F31): `renderCodeImage` in `lib/og.tsx` draws code
  as a 1200px-wide PNG whose height follows the lines (`lib/code-image.ts`:
  at most 60 lines of 74 characters, then "+N more lines"), coloured by
  Shiki's light theme as text runs (`highlightSpans` in `lib/highlight.ts`).
  `/posts/<id>/code/<n>` draws a post's nth excerpt, read as a signed-out
  visitor (held, removed or hidden posts are a 404).
  `/api/code-image?owner&repo&sha&path&start&end` draws the reader's
  selection: a full SHA, a safe path and at most 120 lines, from a public
  repository (`getRepo` refuses private ones), the file fetched through the
  commit-addressed `getContents` cache; it answers `immutable`. The browser
  sends only coordinates.
- **Embeds** (F32): `app/embed/posts/[id]/route.ts` answers a complete
  HTML page built by `lib/embed.ts`, not a React page, so a framed post
  loads no app shell, Convex client or fonts. It reads the post as a
  signed-out visitor (missing, removed, held or hidden posts get an
  "unavailable" page with a 404) and highlights the first excerpt with
  Shiki on the server. Post text goes through the same Markdown subset as
  the app (`lib/post-markdown.ts`: `POST_ELEMENTS`, `remarkLinks`), then
  `hast-util-sanitize` with only those elements, `http(s)` links and
  `target="_blank"`; every link leaves the frame. The response's own CSP is
  `default-src 'none'` with inline styles and script, `https:` images and
  `frame-ancestors *`. Every other path gets `frame-ancestors 'self'` and
  `X-Frame-Options: SAMEORIGIN` from `next.config.ts`. The embed posts its
  height to the parent (`openhub:embed-height`); `public/embed.js` resizes
  `iframe[data-openhub-embed]` elements whose origin matches. The CDN may
  keep an embed for 5 minutes.
  An embed's address also works as a shared link. Its head carries the
  post's link-preview tags (`shareMeta`: `summary_large_image`, the post's
  title and description, canonical `/posts/<id>`), with the image at
  `/embed/posts/<id>/image`, a route that returns the post's
  `opengraph-image` at an address without Next.js's build hash. robots.txt
  gives link-preview crawlers (`LINK_PREVIEW_BOTS`: Twitterbot,
  facebookexternalhit, LinkedInBot, Slackbot, Discordbot) their own group
  that allows `/embed/`; search crawlers are still kept out. A person who
  opens an embed on its own (not framed) is sent on to the post by a line
  of script; crawlers run none, so they still read the tags. X shows the
  large card, not the live post: an interactive embed in a tweet would need
  X's player card, which X approves per site.
- **GitHub URL swap:** `app/[owner]/[repo]/[[...rest]]/route.ts` catches
  any two-or-more-segment path that no OpenHub route claims (static routes
  win) and answers with a 307 from `swapTarget` (`lib/source.ts`): `tree`
  to a folder; `blob`, `blame` and `raw` to a file; `commit` and `compare`
  to `/compose?link=`, which pins the change; any other repository page to
  the repository. GitHub's own top-level names and OpenHub's routes are a 404. The `Location` has no fragment, so browsers keep `#L10-L20`. The
  handler fetches nothing; the reader decides whether the repository is
  public.

### Search and link previews

- **Site address.** `siteOrigin()` in `lib/site.ts` is the origin every
  absolute URL in metadata is built on: `NEXT_PUBLIC_SITE_URL` if set, else
  Vercel's production domain in production (`VERCEL_PROJECT_PRODUCTION_URL`)
  and the deployment's own address in previews (`VERCEL_URL`), else
  `http://localhost:3000`. The root layout sets it as `metadataBase`.
- **Words.** `lib/site.ts` holds the tagline ("Somebody should read the
  code.", `SITE_TAGLINE`), the landing page's title and description
  (`SITE_TITLE`, `SITE_DESCRIPTION`), and the default description that the
  root layout and the web app manifest share (`SITE_SUMMARY`).
- **Site card.** `app/opengraph-image.tsx` is the share image for every
  page without one of its own, the landing page included: built at build
  time with `SiteCardImage` (`lib/og.tsx`) from tempo's `parse.ts`, coloured
  by Shiki. Next.js fills `twitter:image` from it.
- **Metadata merging.** Next.js replaces a page's `openGraph` object
  wholesale, so a page that sets one loses the root's share image unless an
  `opengraph-image` sits beside it. The root sets only `type`, `siteName`
  and `locale`; pages' titles and descriptions flow into `og:` and
  `twitter:` on their own. Posts (`article`, with `publishedTime` and the
  author) and profiles (`profile`) set their own `openGraph`, spreading
  `OPEN_GRAPH_BASE`, and keep their own share images. The landing page sets
  none.
- **Canonical addresses.** The landing page is canonical at `/` (the proxy
  serves it there to signed-out visitors), posts at `/posts/<id>`, profiles
  at `/u/<login>`, collections at `/u/<login>/c/<slug>`. A removed or
  missing post is `noindex`.
- **Crawling.** `app/robots.ts` allows everything but `CRAWL_DISALLOW`:
  the signed-in pages (`PRIVATE_PATHS`), `/api/`, `/auth/`, `/embed/`,
  `/posts/*/code/` and anything inside a repository (`/repos/*/*/`), since
  each of those reads GitHub on our token and the code lives on GitHub
  anyway. Repository front pages, posts, people, collections, topics and
  Explore stay open. `PRIVATE_PATHS` also answer `X-Robots-Tag: noindex,
nofollow` (`next.config.ts`). Off production (`VERCEL_ENV` other than
  `production`), robots.txt disallows everything and every page is
  `noindex` (`isIndexable`).
- **Sitemap.** `app/sitemap.ts` lists `/`, `/explore` and `/explore/reads`;
  posts and people are reached by links, so it needs no database read.
- **Structured data.** The landing page carries a schema.org `WebSite`
  (`siteJsonLd`), serialised by `jsonLd`, which escapes `<` so no value can
  close the script tag.

## GitHub owner pages (F53)

`/repos/<owner>` (`app/(reader)/repos/[owner]/page.tsx`) is a server
render of any GitHub user or organization. Its calls live in
`lib/github.ts` and pass `serverOnly`, so they use `GITHUB_API_TOKEN`
(or no token) and never the viewer's own: a person's token could see more
of their own account, and the page must show everyone the same public
view. `getOwner` reads `/users/<login>` (plus `/orgs/<org>` for an
organization's description); `ownerRepos` reads the owner listing 100 at a
time (`/users/<login>/repos?type=owner` or `/orgs/<org>/repos?type=public`,
by push or name), dropping private repositories and filtering by type and
language as it comes, or GitHub's search (`user:`/`org:`, `fork:true`) when
sorting by stars or finding by name. Pure helpers (`parseOwnerParams`,
`ownerSearchQuery`, `filterOwnerRepos`, `isGitHubLogin`) are in
`lib/owners.ts`. The Overview reads `getProfileReadme` (the profile
repository, checked public, then its README on the default branch) and
`getShowcase`: GraphQL `pinnedItems` through `ownerGraph`, which uses only
`GITHUB_API_TOKEN` and answers null without it, else the six most-starred
sources from search (`choosePinned`). Both are cached for 6 hours.
Contributions read GraphQL `contributionsCollection` (the last year, or
`yearRange` for a calendar year) through `ownerGraph`: the calendar's days
with GitHub's quartile per day (`contributionStep`), its years, and
`commitContributionsByRepository` (5, private ones dropped). The days are
laid out in week columns by `layoutCalendar` (`lib/owners.ts`); a small
client component (`calendar-scroll.tsx`) only scrolls the grid to its end.
Activity reads `/users/<login>/events/public` (`getOwnerEvents`, 100 a
page while pages are full, up to GitHub's 300, dropping any event not
public); `groupActivity` keeps pushes, pull requests opened or merged,
published releases and new repositories, groups them by UTC day and
folds a day's pushes to one branch into one item. Links point into the
reader at full SHAs (`compareUrl` for a push's `before...head` or a pull
request's two ends, the tree for a new branch, a release's tag).
People reads `/orgs/<org>/public_members` (`getPublicMembers`, 30 a
page) and marks members on OpenHub with `users.joined` (by
`users.by_login_lower`, up to 100 logins). On OpenHub is a client
component reading `owners.discussion`: up to 500 posts by a `repoKey`
range on `posts.by_repo_kind` (`ownerKeyRange`: `github:<owner>/` up to
`github:<owner>0`, so `ab` never matches `abc`), counted per repository
(top-level, not held or removed), with the 20 newest turned into views
by `toVisibleViews`; and `tours.forOwner`, the same range over
`collections.by_tour_repo`. Whether the account is on OpenHub comes from
`users.member` (by `users.by_login_lower`), read in the browser so the
Follow button reflects the viewer. `/repos/[owner]/loading.tsx` picks the
owner's or a repository's skeleton by the path. The URL swap also sends a
bare `/<owner>` here (`app/[owner]/route.ts`).

## Tagging people (F54)

`mentions.suggest` (`convex/mentions.ts`) answers the `@` picker with at
most eight OpenHub members for what was typed (`cleanMentionQuery`), in
three groups. **Thread** is worked out on the server from what is being
written about, never from a list the browser sends: for a reply, the
parent's author, the root's, a quoted author, people the parent names,
then authors of the 100 newest replies on `posts.by_root`. For a quote,
the quoted author and the people they name. For a collection the viewer
can see, a tour's repository owners and members (`repoRoles` by
`repoKey`), then the authors of up to 100 posts it holds. **Following**:
with text, the `users.search_text` matches the viewer follows
(`follows.by_pair`); with none, the 8 people followed most recently.
**Other**: the remaining search matches. Every person passes
`ViewerRules` (not the viewer, not suspended, no block either way), and
every post read must be visible, not removed and not held. The pure
helpers (`mentionAt`, `insertMention`, `matchesMention`) are in
`lib/mentions.ts`.

Mentions in posts still notify from the posts trigger (F17). A public
collection's description and item notes notify too:
`notifyCollectionMentions` (`convex/collections.ts`) compares the text
before and after a save (`create`, `edit`, `setItemNote`, a tour's
`insertStep`) and notifies up to ten people newly tagged, through
`notify`, so blocks and mutes apply. When a collection becomes listed,
all of its text counts as new. A collection notification has
`collectionId` instead of a post, groups per collection
(`mention:c:<id>`), and drops out of the list when the collection is
deleted, private, held or removed.

## GitHub network (F55)

`users.createUser` schedules `network.onJoin`, an action that reads up to
five pages of 100 of the newcomer's `/users/<login>/following` and
`/followers` through `githubApi` (their own token if one is kept, else the
server token), then calls `network.record`. That mutation matches GitHub
account ids against `users.by_githubId` and keeps the matched people the
newcomer follows on their `githubImports` row (`by_user`, at most 200
ids), and sends each matched follower a `joined` notification through
`notify` (grouped per day like follows; blocks and mutes apply), unless
the recipient turned the `joined` alert off or the newcomer set
`users.githubFindable` to false. `network.scan` does the same for an
existing member, once a day (`canScan`), without announcing them.

`network.card` reads the row and shows each kept person who is still
findable, not suspended, not followed yet and not blocked or muted either
way, at most 50. `network.followAll` follows only ids on the caller's own
row, at most 50, spending one token of the `follow` limit. `dismiss`
closes the card (creating the row if GitHub was never read). Nothing is
followed without the person pressing Follow, and nothing is written to
GitHub. Pure helpers are in `lib/github-network.ts`.

Stars (8.2): the same read takes up to three pages of
`/users/<login>/starred`, keeps public repositories only (`starredNames`)
as `owner/repo` on `githubImports.starred` (at most 300). `feeds.forYou`
reads that row once and passes `starredRepo` to `score`, ×1.2 when the
viewer doesn't follow the repository (a follow is ×1.4). The card also
lists up to 10 starred repositories with a visible top-level post
(`posts.by_repo_kind`) that the viewer neither follows nor mutes;
`network.followRepos` follows only repositories on the caller's own list
that have been discussed here, so they are known to be public, for one
`follow` token.

## README badge (F55, 8.3)

`app/badge/[owner]/[repo]/route.ts` answers an SVG drawn by `badgeSvg`
(`lib/badge.ts`). It counts visible top-level posts with
`repos.discussed` (capped at 100, read as a signed-out visitor). A
repository with posts is public, so GitHub isn't asked; one without is
checked with `getRepo`, and GitHub's 404 (or a private repository) gives
"not found", so the badge never says more than GitHub would. Answers carry
`Cache-Control: public, max-age=3600` (300 when Convex or GitHub failed),
for GitHub's image proxy, and a CSP that allows nothing to load. `badge`
is in `OPENHUB_ROUTES`.

## Opening a GitHub issue (F55, 8.4)

"Open an issue on GitHub" in a post's menu builds a link to
`github.com/<owner>/<repo>/issues/new` in the browser (`newIssueUrl`,
`lib/github-issue.ts`) from what the post view already holds: the title
from the post's first line, and a body with the post's address, a
`blob/<commitSha>/<path>#Lx-Ly` permalink for each quoted range in the
first source's repository (GitHub renders those as code), a suggested
replacement as a fenced block, or a diff post's compare or commit link.
A body too long for a URL (7,500 characters) drops the suggestions, then
everything but the post's address. Nothing is sent to GitHub by OpenHub,
no scope is needed, and the person files the issue there themselves.

## Releases (F55, 8.5)

A daily cron runs `releases.run` (`convex/releases.ts`): it pages through
`repoStats` for repositories with followers, sorts them by when their
release was last read (never first), and reads
`/repos/<o>/<r>/releases?per_page=10` for up to 400 of them with the
server token. `latestRelease` (`lib/releases.ts`) keeps the newest
published release that is neither a draft nor a prerelease, and the one
before it; a 404 clears the row. Rows live in `releases` (`by_repo`, one
per repository). `releases.forFollowing` reads the viewer's 200 newest
repository follows and returns up to three releases from the past seven
days, skipping muted repositories. "Discuss" opens `compareUrl(previous,
tag)` in the reader, or the tag's files for a first release.

## Importing a gist (F55, 8.6)

`gists.importGist` (a Convex action) takes a gist link, finds its id
(`parseGistId`, `lib/gists.ts`), reads `GET /gists/<id>` through
`githubApi` with the person's own token when one is kept, and answers the
first text file as `{ title, language, code }` via `originalFromFile`,
only when the gist is public and its owner's GitHub id is the signed-in
person's (`users.githubId`). Secret gists, other people's gists and
truncated files are refused with a message. It only fills Write's field:
the post is checked like typed code when it is published (F30).

## Sponsor link (F55, 8.7)

The owner page asks `hasSponsors` (`lib/github.ts`) alongside the
profile: `repositoryOwner { ... on Sponsorable { hasSponsorsListing } }`
through `ownerGraph`, with the server token only, cached for a day. It
answers false without `GITHUB_API_TOKEN` or when GitHub fails, so the link
only shows when GitHub says the listing exists.

## Landing page

`/welcome` is static apart from a few client islands: `PointerField`
(pointer position as CSS variables), `ScrollStage` (scroll progress as
`--p`), `Reveal` (plays an entrance once in view) and `UrlSwap` (the link
demo, which runs `swapTarget` in the browser and fetches nothing). The
proxy decides what `/` is: for a request without the `oh_browse` cookie it
asks Convex whether the session is signed in, and rewrites a signed-out
visit to `/welcome`, keeping the address. `/?browse` sets the cookie for a
year and redirects to `/`, which is then the feed (`homeRoute` in
`lib/landing.ts`). The landing's "Look around first" and "Home feed" and
the sign-in page's "Keep browsing" link there, as full page loads so the
proxy sees them. `welcome` is in
`OPENHUB_ROUTES`, so `github.com/welcome` isn't swapped.

## Caching

The reader's GitHub calls use the Next.js fetch cache. Commit-addressed
content (`contents`, `readme` at a SHA) is cached indefinitely, because it
can't change. Repository metadata is cached for 5 minutes and branch-to-SHA
resolution for 1 minute. Search is cached for 10 minutes and trending for an
hour. Owner pages (F53): profiles, repository listings and searches within
an owner for an hour; public activity for 30 minutes; profile READMEs and pinned repositories (a cached
GraphQL POST) for 6 hours. The file tree's listing route sends `Cache-Control` to match: immutable
for a SHA, 60 seconds for a branch. In the browser, the tree keeps every
listing it has loaded for as long as the repository stays open.

## Rendering

- The reader highlights on the server with Shiki, using dual light and dark
  themes through CSS variables. Files over 6,000 lines render as plain text.
- Excerpts in posts are coloured by the server too. A card shows plain text,
  and once it comes within 400px of the screen it asks `POST /api/highlight`
  (`app/api/highlight/route.ts`). Cards that appear together share one
  request of at most 24 snippets. The route accepts only same-origin requests
  and snippets under 40,000 characters (`parseHighlightBatch` in
  `lib/source.ts`), and keeps the last 2,000 results in memory, since feeds
  show the same excerpts to many readers. The browser never downloads Shiki:
  running it there cost about 600ms of main-thread time per feed on a
  mid-range phone.
- Pages that open on posts render their first page on the server. Home,
  Explore's trending posts, profiles (Posts and Replies tabs), a post with
  its replies and thread, and topic and language pages load their data with
  `seedQuery` and `seedPage` (`lib/seed.ts`) and wrap their client view in
  `<Seeded>` (`components/data/seeded.tsx`). The client hooks
  `useSeededQuery` and `useSeededPaginatedQuery` (`components/data/seed.tsx`)
  answer from that seed until the live subscription returns, then follow it,
  so the HTML holds the posts and hydration matches it. Seeds are found by
  the query's name and its arguments (`seedKey` in `lib/seed-key.ts`), so a
  seed only answers the exact call it was loaded for; page sizes live there
  too, for both sides. `<Seeded>` renders the same view unseeded as its
  Suspense fallback, so a slow query never holds up a page or a navigation.
- Seeds load as the reader: `lib/seed.ts` passes their own Convex session
  token, so visibility, blocks and private Likes apply exactly as in the
  browser, and these pages are rendered per request and never cached as
  shared. A failed seed loads nothing and the view loads in the browser as
  before.
- Seeded views render on a server in UTC with its own locale, so anything in
  the reader's time zone or locale waits for hydration: tooltips with a local
  date (a post's time, a quoted post's, "Edited …") use `useHydrated`
  (`lib/use-hydrated.ts`), and counts are formatted as `en-US`. React keeps a
  server attribute that differs on hydration, so the tooltip would otherwise
  show UTC.
- The root layout's `ServerSession` (`components/data/server-session.tsx`)
  reads who is signed in from the session cookie (and their `users.viewer`
  row) and `useViewer` uses it until the browser's own session check
  finishes, so signed-in and signed-out parts render complete on the server
  instead of as placeholders.
- Relative times ("12m") can differ by a minute between the server and the
  browser; their elements carry `suppressHydrationWarning` and refresh with
  the next live update.
- Post text is a safe Markdown subset (no images or headings), parsed by
  `lib/post-text.ts` without a Markdown library so cards stay cheap to
  render; links with unsafe schemes are dropped and raw HTML shows as text.
  Embeds still use remark on the server (`lib/embed.ts`). READMEs allow
  sanitized HTML, and their relative links and images are rewritten to the
  reader and to GitHub at the same commit.

- Every main route has a `loading.tsx` (home, a post, a profile,
  notifications, bookmarks, snippets, topics, languages, Write, settings;
  Explore and the reader had theirs). In production Next prefetches these
  shells with the links on screen, so a tap shows the page's skeleton
  without waiting for the server; the layout (navigation, rail, tab bar)
  stays mounted. `app/manifest.ts` is served at `/manifest.webmanifest`,
  which the proxy skips.

## Performance

Measured with a production build (`next build && next start`) against a
local Convex backend seeded with about 750 posts and a GitHub stand-in that
answers in 120ms. Each page loads in a fresh browser at 390×844 with the CPU
slowed 4× and a 40ms, 9 Mbps network. "Ready" is when the first post, code
line or `[data-ready]` element is in the page; LCP is when the largest
element paints; TBT is the main thread's blocking time (long tasks beyond
50ms); JS is the gzip size of the page's scripts. Numbers are medians of
warm loads.

| Page               | Before: ready / LCP / TBT / JS | Now: ready / LCP / TBT / JS |
| ------------------ | ------------------------------ | --------------------------- |
| Home               | 1246 / 1020 / 352ms / 578K     | 203 / 456 / 360ms / 292K    |
| Explore            | 1269 / 364 / 953ms / 577K      | 201 / 400 / 150ms / 294K    |
| Repository         | 192 / 432 / 520ms / 564K       | 194 / 424 / 277ms / 294K    |
| File in the reader | 198 / 452 / 260ms / 343K       | 192 / 432 / 195ms / 335K    |
| Profile            | 1276 / 1372 / 903ms / 580K     | 202 / 444 / 327ms / 294K    |
| Post               | 1126 / 1176 / 377ms / 575K     | 199 / 388 / 206ms / 292K    |

1. Code colour for excerpts moved to the server (see Rendering): Shiki and its
   WebAssembly regex engine no longer load in the browser. Blocking time on
   Explore fell from 953ms to 149ms.
2. First pages render on the server (see Rendering), and who is signed in is
   known there too. Posts appear about 1 second sooner. Hydrating
   server-rendered cards happens in one task, so blocking time on pages full
   of cards rose until step 3.
3. Post text is parsed by `lib/post-text.ts` instead of react-markdown,
   remark and micromark, which stay on the server for READMEs and embeds.
   It follows the same rules for what posts use; `tests/post-text.test.ts`
   checks it against the old renderer's output for each case. Tables and
   task-list boxes now stay as typed text. 42K less script on every page.
4. Menus load when first reached for (`components/ui/deferred-menu.tsx`).
   The post card's "…" menu and repost menu, the sidebar's account menu
   and the profile's "…" menu render a plain button; hovering it starts the
   download, and a tap or Enter loads the menu and opens it at once. The
   dropdown library (about 30K), the menus' mutations, dialogs, folder and
   collection pickers and share items left the first load of every page but
   Explore (its filters) and Bookmarks (its folders); cards also hydrate
   without a dozen mutation hooks each. `tests/bundle-guards.test.ts` fails
   if an eager module imports them again.
5. Fonts: Geist and Geist Mono come from `next/font/google` as Latin
   subsets (29K and 23K instead of 70K and 71K), and Newsreader's italic is
   a second, unpreloaded face of the same family, fetched only by pages that
   show italic text. Preloaded fonts went from 263K to 110K. Chrome holds
   the first paint until preloaded fonts arrive (dropping the preloads made
   it later, not sooner), so these bytes count on every first visit.

Steps 4 and 5 were measured without a Convex backend (the build sandbox
couldn't download one), on a production build, at 390×844 with the CPU
slowed 4× and a 40ms, 9 Mbps network. Pages therefore rendered without
posts; medians of five loads:

| Page               | Before: FCP / TBT / JS | After: FCP / TBT / JS |
| ------------------ | ---------------------- | --------------------- |
| Home               | 368 / 148ms / 281K     | 376 / 166ms / 247K    |
| Explore            | 368 / 142ms / 274K     | 368 / 110ms / 269K    |
| Repository         | 440 / 279ms / 303K     | 412 / 248ms / 279K    |
| File in the reader | 436 / 250ms / 303K     | 400 / 206ms / 279K    |
| Profile            | 364 / 149ms / 274K     | 364 / 336ms / 240K    |
| Post               | 368 / 315ms / 281K     | 356 / 128ms / 247K    |

Script fell 9–12% on every page but Explore. First paint moved within the
run-to-run noise (about ±30ms here), and blocking time without posts on
the page is noisy (the profile's 336ms is one slow set of runs); the
saving from cards hydrating without their menus needs pages with posts,
so it should be measured with a backend.
