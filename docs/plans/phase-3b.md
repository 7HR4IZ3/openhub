# Phase 3b plan: the rest of discovery

Phase 3a built search, trending, reader markers, topic and language pages,
and most of the profile. Phase 3b finishes discovery with the six items it
left: following topics (F4), suggested people (F5), Explore filters (F37),
the repository hub (F39), readable picks (F40), and profile top languages
and Likes (the rest of F46).

Everything here uses data OpenHub already has, or GitHub's public API with
the server token. No new services.

## Decisions

These are recommendations. The ones marked **(owner)** need your answer
before their slice starts; the rest stand unless you say otherwise.

1. **Topics are GitHub's.** A topic is a post tag (`t:<topic>`,
   `l:<language>`) as Phase 3a writes them in `postTags`. Following one
   follows that tag. OpenHub still invents no taxonomy.
2. **Followed topics reach both feeds (owner: yes).** They fan out into
   Following like followed repositories do (a new `feedItems.reason` of
   `"tag"`), and they raise a post's score in For you. The alternative is
   For you only, which avoids fan-out for busy topics but makes "Following"
   mean less. Recommended: both, with the same paged fan-out jobs as
   repositories.
3. **Suggestions are computed on read, from bounded reads.** No cron and
   no stored scores: a few indexed queries of at most a few hundred rows,
   cheap enough for a query and always current with follows, blocks and
   mutes.
4. **Repository hub counts are kept by triggers.** Per-file and per-person
   counts for a repository (`fileStats`, `repoPeople`) are maintained when
   posts are written and deleted, like every other count, with a migration
   for older posts that you run by hand.
5. **Readable picks come from a daily cron** over a fixed set of GitHub
   searches, scored by a pure function, using the server token only. Admins
   can hide a pick.
6. **Top languages come from GitHub (owner).** The recommendation was
   OpenHub posts; the owner chose GitHub. The profile shows the languages
   most common across the person's own public repositories, from one
   cached GitHub call made by the Next.js server.
7. **Likes are private, and can be made public (owner).** The Likes tab
   is yours alone until you turn on "Public likes" in Edit profile; then
   anyone can open it.

---

### 3b.1 Follow topics and languages (F4) — M

**As built** (shipped):

- `tagFollows` as planned, plus `tagStats { tag, followerCount }` kept by
  the `tagFollows` trigger, for the pill's count. `feedItems` gained
  `reason: "tag"`, an optional `tag` and the index `by_owner_tag`.
- `tags.follow` / `unfollow` / `followStatus` / `followed` in
  `convex/tags.ts` (at most `MAX_TAG_FOLLOWS` = 100, the `follow` rate
  limit).
- Fan-out: `fanout.fanOutPost` gained a `tags` stage after people and the
  repository, one job per 200 followers of each of the post's tags
  (sorted, resumed by `tagIndex`). `addFeedItem` keeps one item per reader
  and post, so a post reaches a reader once. Following backfills the tag's
  20 latest posts (`backfillTag`); unfollowing (`removeTag`) deletes what
  the tag added, except posts the reader still gets through its author,
  repository or another followed tag, which are moved to that reason.
  `ownReason` (also used by undoing a repost) now knows tags too.
- For you: `score` takes `followsTag` (×1.3); `feeds.forYou` reads the
  viewer's followed tags once and each candidate's `postTags`.
- UI: the eye pill (`components/discovery/tag-follow-button.tsx`) in the
  header of `/t/<topic>` and `/lang/<language>`; "Your topics"
  (`components/discovery/followed-tags.tsx`, an eye glyph) above "Start
  here" in Explore's rail and, below 1024px, in the page; a context line
  with the hash or `<>` glyph and the tag's name on Following items.
- Tests: `tests/tag-follows.test.ts`.

The plan as written:

- **Schema:**
  - `tagFollows { userId, tag }`, with indexes `by_user`, `by_tag` and
    `by_pair`.
  - `feedItems.reason` gains `"tag"`, and `feedItems` an optional `tag`.
- **Functions:**
  - `tags.follow({ tag })` / `tags.unfollow({ tag })`. The tag must be a
    valid `t:` or `l:` tag (`TOPIC_RE`, `LANGUAGE_RE`). At most 100 follows
    per person. Rate-limited like other follows.
  - `tags.followStatus({ tag })` and `tags.followed({ paginationOpts })`.
  - Fan-out: when a post's tags are written, enqueue a `"tag"` stage in
    `fanout.fanOutPost` that pages through `tagFollows.by_tag`. A post
    reaches a reader once, however many of its tags they follow.
    Unfollowing removes that tag's items, like unfollowing a repository.
  - For you: `ranking.score` gets `followsTag`, set when one of the
    candidate's `postTags` is followed (one `by_post` read per candidate,
    against the viewer's followed set read once).
- **UI:**
  - A Follow pill on `/t/<topic>` and `/lang/<language>`, like a
    repository's.
  - Signed in, Explore's rail (and its column on phones) lists your topics
    as chips above "Start here".
  - Following items that came through a topic get a context line: the hash
    glyph and the topic.
- **Done when:** tests cover follow limits and invalid tags, fan-out once
  per reader, removal on unfollow, mutes and blocks still applying, and the
  For you boost.

### 3b.2 Suggested people (F5) — M

**As built** (shipped):

- `convex/people.ts`: `people.suggested({ limit })` (at most 10) and
  `people.dismiss({ userId })`. Sources and bounds as planned: up to 50
  followed repositories (maintainer by login; the newest 20 posts of the
  first 10), the newest 20 posts of up to 10 followed tags, the last 200
  reactions and 50 replies. Weights: maintains 3, replied 2, posts about a
  repository or tag 1, reacted 1, each counted once per subject
  (`rankCandidates`, ties to more followers); at most 100 candidates are
  checked against follows, dismissals, blocks, mutes and suspension.
  Each row's reason is one line (`reasonText`): "Maintains x/y", "Posts
  about x/y", "Posts about rust", "You reply to them", "You react to their
  posts".
- `suggestionDismissals` uses one index, `by_pair`, for both reads.
- UI: `components/people/who-to-read.tsx`, in the right rail on every page
  (three people; the reason wraps to two lines there) and above the empty
  Following feed's note (five).
- Tests: `tests/people.test.ts`.

The plan as written:

- **Query:** `people.suggested({ limit })`, signed in only. Candidates,
  with a reason each:
  - **Maintains what you read:** OpenHub users whose login is the owner of
    a repository you follow (`repoFollows.by_user`, at most 50).
  - **Posts about what you follow:** authors of recent posts about
    repositories and topics you follow (`posts.by_repo_kind`,
    `postTags.by_tag`; at most 20 posts each).
  - **You engage with them:** authors of posts you reacted to or replied to
    recently (`reactions.by_user`, your replies; at most 200).
  - Minus yourself, people you follow, block or mute, people who block you,
    and suspended accounts. Ranked by a weighted count of reasons, ties
    broken by follower count.
- **Dismissing:** an × records `suggestionDismissals { userId, targetId }`
  (`by_user`), and the query skips them.
- **UI:**
  - Right rail, signed in: "Who to read", three people with avatar, name, a
    one-line reason ("Posts about vercel/ms") and a Follow pill.
  - An empty Following feed shows the same list instead of only an empty
    state.
- **Done when:** tests show each exclusion, the ranking, and dismissals.

### 3b.3 Explore filters (F37) — S

- **Helper:** `repoSearchQuery(q, filters)` in `lib/source.ts` builds
  GitHub qualifiers from URL parameters: `lang`, `stars` (100, 1k, 10k),
  `active` (pushed in the last 30 days), and `sort` (best match, stars,
  recently updated). Unit-tested, including stripping qualifiers the user
  already typed.
- **Has discussion:** `repos.discussed({ repoKeys })` returns which of a
  results page's repositories have at least one visible post (one
  `posts.by_repo_kind` read each, at most 20). The filter keeps those, and
  every result that has discussion gets a reply glyph with its post count.
- **Good first read:** links to the readable picks (3b.5).
- **UI:** a row of outline filter pills under the Repositories tab (a
  language menu, stars, active, has discussion), the active ones accent;
  on phones one sideways-scrolling row. Filters live in the URL so results
  can be shared.
- **Done when:** helper tests, and the tab checked at the three widths.

**As built** (shipped): as planned, with these choices.

- Language, stars and order are pill menus (each with an "Any" choice);
  Active and Discussed are on/off pills; an × at the row's end clears
  them all and stays in reach while the row scrolls on phones. The
  language menu offers 14 common languages; any valid language works in
  the URL (`lang`), and the pill shows it.
- `repos.discussed` counts each repository's visible top-level posts up
  to 100 (`DISCUSSED_CAP` in `lib/source.ts`) and leaves out the ones with
  none. Explore asks for every results page, filter or not, so each row
  with posts shows an accent reply glyph and the count ("100+" past the
  cap). If Convex can't be reached, the counts are simply missing.
- The Discussed filter keeps only the 20 GitHub results that have posts,
  so a page can show fewer than 20; its empty state says so.
- "Good first read" came with 3b.5: a pill at the row's end linking to
  the picks.

### 3b.4 Repository hub (F39) — L

- **Schema** (counts kept by the posts trigger, decremented on delete and
  removal; only public repositories have posts, so nothing private is
  counted):
  - `fileStats { repoKey, path, posts }`, indexes `by_file` and
    `by_repo_posts`.
  - `repoPeople { repoKey, userId, posts, lastAt }`, indexes `by_pair` and
    `by_repo_posts`.
  - Migrations `fileStats` and `repoPeople` fill them from `codeRefs` and
    older posts. You run them by hand.
- **Queries:**
  - `repos.fileHeat({ repoKey })`: the 500 most-discussed paths. The
    client sums them into folders.
  - `repos.people({ repoKey, paginationOpts })`: active people, most posts
    first, with visibility applied.
  - `repos.followers({ repoKey, paginationOpts })`, from
    `repoFollows.by_repo`.
  - `posts.byRepo` gains `sort: "top"`: the last 200 top-level posts about
    the repository, ranked by `ranking.score` without the freshness decay.
- **UI:**
  - The repository's Discussion column gets tabs Posts, Top, Questions and
    People. People lists active people, then followers.
  - The file tree marks discussed files and folders with a small accent dot
    whose strength follows the post count, and a count on hover. On phones
    the dot shows in the folder list.
- **Done when:** tests for the counters (insert, delete, removal, a post
  quoting several files), the migrations, and the people list's visibility
  rules; the tree checked at the three widths in both themes.

**As built** (shipped): as planned, with these choices.

- A post counts while it is neither held nor removed. The posts trigger
  adds it on insert, and on any update that changes that (approval,
  removal, restore, the author deleting a post that has replies) adds or
  takes it away; deleting a counted post takes it away
  (`convex/repoStats.ts`). Poll options' code counts like a post's
  sources. `repoPeople` counts replies with code too (any post whose
  `repoKey` is the repository).
- The migrations recount rather than add, so running them twice is safe:
  `fileStats` runs over `codeRefs` and recounts each file once (at its
  first ref; up to 4,000 refs a file), and `repoPeople` runs over posts
  and recounts each repository once (at its first post; up to 8,000
  posts). Both run after `codeRefsBackfill` in `migrations:runAll`.
- Top is its own query, `posts.topByRepo` (30 posts from the last 200,
  by `ranking.engagement`), rather than a `sort` on the paginated
  `posts.byRepo`: a ranked list doesn't page by cursor.
- Heat dots: an accent dot at 45%, 70% or full strength for 1–2, 3–9 and
  10+ posts (`heatLevel`), with the count on hover, at the end of each row
  in the tree and in the folder list (so phones see them without the
  drawer). Folders sum the files under them (`heatByPath`). The tree reads
  `repos.fileHeat` once, in the tree's provider.
- People: "Posting about <repo>" (a reply glyph and each person's count),
  then "Following <repo>" (an eye glyph), each with Follow pills and Show
  more. Suspended people and anyone blocked either way with the viewer
  are left out.

### 3b.5 Readable picks (F40) — M

- **Scoring:** `readableScore(meta)` in `lib/source.ts`, pure and tested.
  Smaller repositories score higher (GitHub's `size`), and a repository
  gains for a README, a licence, a `test`/`tests`/`spec` folder at the root,
  and a push in the last year; forks and archived repositories are left out.
- **Cron:** `picks.refresh`, daily, runs a fixed set of searches (one per
  common language: `language:<l> stars:>200 size:<5000 archived:false`),
  reads the root folder of the top 10 of each, and writes the best 40 to
  `readablePicks { repoKey, owner, repo, language, description, stars,
score, reasons, rank, hidden }`, `by_rank`. About 100 GitHub calls a day
  with the server token.
- **Admin:** `picks.hide({ repoKey })`, admins only, keeps a pick out until
  it is shown again.
- **UI:** Explore gets "Good first reads" (a book glyph) above "New this
  week": rows like `RepoRow` with the reasons as small mono chips ("small",
  "tests", "README"). The "Good first read" filter links there.
- **Done when:** scoring tests, the cron tested with a stubbed GitHub, and
  hidden picks staying hidden.

**As built** (shipped): as planned, with these choices.

- Ten languages (`PICK_LANGUAGES`): one search each
  (`language:<l> stars:>200 size:<5000 archived:false fork:false`, by
  stars), then the root folder (`/contents/`) of each of the top 10: about
  110 GitHub calls a day, with the server token (`GITHUB_API_TOKEN`).
- Scoring: size gives 3, 2 or 1 (≤500 KB, ≤2 MB, under 5 MB); a test
  folder (`test`, `tests`, `spec`, `specs`, `__tests__`) and a README add
  2 each; a licence (GitHub's, or a `LICENSE`/`COPYING` file) and a push
  in the last year add 1; stars add at most 0.6, so they only break ties.
  Reasons: `small` (≤2 MB), `tests`, `readme`, `license`, `active`.
- The best 40 are kept, at most 6 per language (`choosePicks`). A day when
  GitHub returns nothing keeps the previous picks.
- Hidden rows are never deleted by a refresh, and a hidden repository
  picked again is updated but stays hidden. Admins see an eye-off button
  on each pick, and `/explore/reads` lists hidden picks for them with a
  button to show each again (`picks.hiddenPicks`).
- Explore shows the first 5 above "New this week", with a chevron and the
  remaining count leading to `/explore/reads`, which lists all of them
  with a row of language chips (`?lang=`). The "Good first read" pill in
  the Repositories filters links there, in the chosen language when it is
  one of the ten.

### 3b.6 Top languages and Likes (F46, rest) — S

**As built** (shipped; the owner chose GitHub languages, and Likes private
by default with a switch to make them public):

- `getUserLanguages(login)` in `lib/github.ts` reads
  `/users/<login>/repos?type=owner&sort=pushed&per_page=100` (cached a
  day, server token first and the viewer's own token when it is
  rate-limited, like every reader call) and `topLanguages` in
  `lib/source.ts` keeps the three primary languages most of their own
  repositories use, forks left out, ties to the more recently pushed. An
  unknown account or a GitHub failure shows no chips. `users.showLanguages`
  (shown when unset) hides them.
- `ProfilePage` (`components/people/profile-page.tsx`) is the server
  wrapper every profile tab uses: it streams the chips into
  `ProfileView`'s `languages` slot inside `Suspense`, so the page doesn't
  wait for GitHub. Nothing changes in `users.profile`.
- `posts.liked({ userId, paginationOpts })` reads `reactions.by_user_kind`
  newest first and passes the posts through `toVisibleViews`. Others get
  nothing unless `users.likesPublic` is true, and nothing across a block
  either way or for a suspended account. `/u/<login>/likes` sits between
  Replies and Collections: always on your own profile (with a lock line
  while private), on others' only when public.
- Added on request: a full Edit profile page, `/settings/profile`
  (`components/settings/profile-settings.tsx`), replacing the dialog: what
  comes from GitHub (with a link to change it there), bio and website,
  switches for Public likes and Top languages (`components/ui/switch.tsx`),
  and links to Privacy and (for moderators)
  Moderation, which leave the phone profile's button row. One Save in the
  header sends `users.updateProfile`, which now also takes `likesPublic`
  and `showLanguages` (left out, each stays as it is). At the owner's
  request the pinned post isn't on this page: pinning stays in a post's
  "…" menu, and the profile marks the pinned post with a "Pinned" tag.
- Tests: `tests/profiles.test.ts`.

The plan as written:

- **Top languages:** `users.profile` returns `languages`: the three
  `l:` tags most common across the person's last 200 top-level posts
  (`posts.by_author_kind`, then `postTags.by_post`). The profile shows them as
  language chips linking to `/lang/<language>`, under the bio.
- **Likes:**
  - `reactions` gains the index `by_user_kind` (`userId`, `kind`).
  - `posts.liked({ paginationOpts })` returns your own `like` reactions,
    newest first, through `toVisibleViews`.
  - Your own profile gets a Likes tab (heart glyph). Nobody else's does.
- **Done when:** tests show the language counts, that Likes lists only your
  own and drops hidden or removed posts, and that another person's profile
  has no Likes.

---

## Order

1. **3b.6** first: small, and it finishes the profile.
2. **3b.1**, which 3b.2 builds on (topics you follow are a suggestion source).
3. **3b.2**.
4. **3b.3**, then **3b.5**, which the "Good first read" filter links to.
5. **3b.4** last: the largest, and it needs two migrations.

## Migrations

| Slice | What to run                                                      |
| ----- | ---------------------------------------------------------------- |
| 3b.1  | nothing: a new table and optional fields                         |
| 3b.4  | `migrations:runAll --prod` fills `fileStats` and `repoPeople`    |
| 3b.6  | nothing: a new index on `reactions` (Convex builds it on deploy) |

## Owner's answers

1. Topics in the Following feed as well as For you: yes.
2. Top languages from OpenHub posts rather than GitHub: no, from GitHub.
3. Likes private: private by default, and each person can make theirs
   public.
