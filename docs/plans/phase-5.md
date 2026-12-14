# Phase 5 plan: depth and retention

Phases 0–4 built the loop: read code, quote it, post and discuss it, and
find more to read. Phase 5 gives people reasons to come back and to go
deeper. It adds tools for reading a repository, alerts when quoted code
changes, guided tours, and quieter ways to follow what you care about.

**In:** fixes for what the performance work cost (5.0), feed tuning (F7),
view counts for authors (F25), "this code changed" alerts (F29), original
snippets (F30), tours (F38), the reader's file finder, symbol outline and
history (F42–F44), maintainer badges (F47), reading activity (F48), and
watch alerts with a weekly digest (F50).

**Out:** F45, the branch and tag picker, shipped early in December 2026.
Email of any kind (decision 4 in [`README.md`](README.md)). AI
explanations, communities, private repositories and other providers stay
under "Carried over" in the roadmap. An offline service worker is not
planned yet.

## Decisions

1. **The experience comes before speed.** A performance change that loses
   a feature, delays a common action noticeably, or can break a page
   doesn't ship. Every speed change lists what a person sees differently,
   and the owner signs off on any visible cost (owner, December 2026).
   5.0 repairs the cases that slipped through in Phase 4.
2. **No new services.** Counters, crons and job queues stay in Convex.
   `@convex-dev/workpool` is already installed. `@convex-dev/sharded-counter`
   is added for views (F25); `docs/DECISIONS.md` records why.
3. **Code is still fetched by the server at a full SHA.** Change alerts,
   history and blame read GitHub through `lib/github.ts` or Convex actions.
   An alert's diff is computed on the server from two fetched versions.
   F30 is the one exception: its code is the author's own text, labelled
   as such, and never presented as coming from a repository.
4. **Public repositories only.** A snippet whose repository went private
   or disappeared gets a "no longer available" alert and is never
   refetched. Tours can only hold public files.
5. **Personal signals stay private.** View counts are shown to the author
   only. Reading activity is off by default; when it's off, nothing about
   your reading is shown to anyone. Suggestions may use it privately, and
   you can clear it.
6. **Alerts are bounded.** At most one watch alert per repository per day
   per person, one change alert per snippet per change, and one digest a
   week. Each kind can be turned off in Settings.

---

### 5.0 What the performance work cost — S/M (first)

The December 2026 audit of commits edd28ca, d819c63 and 03c62a3 found
these losses. Fix them before new features.

- **Menus that load on first use (03c62a3).** The post "…", Repost/Quote,
  account and profile menus.
  - A failed download (offline, or an old tab after a deploy) throws to
    the route's error page. Catch the failure in `DeferredMenu`: keep the
    button, retry once, then reload the page if the build has changed.
  - Phones have no hover to start the download early, so the first tap
    waits. Fetch the menus' code once the page is idle
    (`requestIdleCallback`, after hydration) and on `pointerdown`, so the
    tap itself doesn't pay for it. If a first tap on a mid-range phone
    still waits more than about 100ms, put the post menus back into the
    page's first load.
- **Reactions and quotes.** "See reactions" and "See quotes" live only in
  a post's "…" menu. On a post's own page, show a counts line under the
  text, such as "21 reactions · 3 quotes", linking to both pages. They
  then need no menu at all.
- **Fonts (03c62a3).** The Latin-only subsets send other scripts to
  system fonts. That includes Cyrillic, Greek, Vietnamese, and Latin
  letters such as ł, ř and ș, which breaks the alignment of code columns.
  Add the `latin-ext` subset to all three families, plus `cyrillic` and
  `greek` to Geist and Geist Mono. Keep only the Latin files preloaded,
  so other scripts download when a page uses them.
- **Code colour (edd28ca).** An excerpt whose `/api/highlight` request
  fails stays plain. Retry with backoff, and colour the first screen's
  excerpts during the server render along with the seeded posts, so they
  never show uncoloured.
- **Post text (d819c63).** Markdown tables and task-list boxes in posts
  show as typed text. Add both to `lib/post-text.ts`. Tables render as a
  scrolling, read-only table, and boxes as disabled checkboxes, matching
  GitHub.

**Done when:** `tests/bundle-guards.test.ts` checks the retry path, the
post-text tests cover tables and task lists against the old renderer, and
LAUNCH has hand checks:

- a menu opens offline after one visit;
- an old tab still opens a menu after a deploy;
- a first tap on a phone opens its menu at once;
- a name in Cyrillic renders in Geist.

### 5.1 Feed tuning (F7) — M

- **Data:** `feedPrefs { userId, kind: "hideReposts" | "lessRepo", value }`
  with indexes `by_user_kind` and `by_user_kind_value`.
- **Rules:** applied at read time in `ViewerRules`, in feed mode only, so
  undoing a preference restores past posts.
  - **Hide reposts:** someone's reposts leave your Following feed, and
    their own posts stay.
  - **See less of a repository:** its posts score ×0.3 in For you and
    trending, and are never removed outright. Muting (F6) is still there
    for "never".
- **UI:**
  - "Hide @ana's reposts" in a repost's "…" menu.
  - "See less of owner/repo" in a post's "…" menu.
  - A Settings → Feed list to undo either.

**Done when:** tests cover both rules in each feed, undo, and that
profiles and search are unaffected.

### 5.2 View counts for authors (F25) — M

- **Counting:** a post card that is at least half visible for one second
  counts once per session. The client batches IDs, at most 50 per call
  and one call every 10 seconds, to `views.record`. The mutation is rate
  limited per person, and per IP for signed-out readers through the
  Next.js route.
- **Storage:** `@convex-dev/sharded-counter`, keyed by post. Your own
  views don't count.
- **Display:** only the author sees a count, as an outline eye icon and
  number at the end of the action row. It is absent for everyone else
  and never shown in public output (embeds, images, RSS).

**Done when:** tests cover the batching limits, self-views, who can read
a count, and that held and removed posts stop counting.

**As built:** batches go to a Next.js route, `/api/views`, for everyone:
signed in it calls `views.record` with the reader's token; signed out it
calls `views.recordAnonymous` with the server secret and a hash of the
address, so the rate limit "per IP" is per hashed address. A card that
fills half the screen also counts, so a long post can. On phones the eye
sits after the date in the name line rather than in the action row, which
has no room; the action row itself was tightened on phones, and reaction
counts fold to icons only when it still doesn't fit.

### 5.3 "This code changed" alerts (F29) — L

- **Data:** `snippetChecks { snippetId, ownerId, repoKey, ref, lastHeadSha,
status: "same" | "changed" | "moved" | "deleted" | "unavailable",
checkedAt, diff }`, with indexes `by_snippet` and `by_repo_ref`.
- **Job:** a daily cron enqueues one workpool task per repository and
  branch with saved snippets (built as one action that walks the groups in
  turn: 200 calls fit in one action's time). Each task does the following:
  1. Read the branch head, one call.
  2. If the head hasn't moved, stop.
  3. Otherwise fetch each saved file at the head.
  4. Compare the saved lines using `lib/diff.ts`.
  5. Find moved lines by searching for the excerpt nearby.
- **Alerts:** a notification "Code you saved changed" links to a
  side-by-side view: the saved version and the current one, both pinned
  to SHAs. From there you can re-save at the new commit or post the
  change as a diff post.
- **Limits:** at most 500 snippets per person are checked, and at most
  200 calls per run, using the server token. The remainder carries over
  to the next day.

**Done when:** tests cover same, changed, moved, deleted and private
results, one alert per change, and the per-run cap.

### 5.4 Original snippets (F30) — M

- **Schema:** `posts.original`, `{ title, language, code }`, up to 200
  lines and the post code limit in characters, beside `sources` and `diff`
  rather than in them (built that way: no repository fields to special-case
  in `codeRefs`, tags or the fetch path).
- **Writing:** the code field gets a "Write your own" tab with the code
  editor and a language picker.
- **Rendering:** the excerpt header reads "Not from a repository", with
  the title and language and no commit or licence. A small badge marks it
  wherever excerpts appear: cards, embeds, images and share cards.
- **Rules:**
  - Original code never creates `codeRefs`, never feeds file stats or
    tags, and can't be "opened in the reader".
  - Moderation and reporting apply as to any post text.

**Done when:** tests cover limits, that tags and codeRefs skip original
code, and that every renderer shows the label.

### 5.5 Tours (F38) — L

- **Data:** `collections.isTour`. A tour's items are files or line
  ranges, each pinned to a SHA, with a note of up to 2,000 characters.
  Snippets and posts can still be items.
- **Reader mode:** `/c/<login>/<slug>/tour/<n>` opens the reader at step
  _n_, with the note in a panel (a bottom sheet on phones) and
  Back/Next. Keyboard: `[` and `]`.
- **Discovery:** staff picks, admin-chosen public tours, appear on
  Explore under "Tours". A repository's hub lists public tours of it.

**Done when:** tests cover ordering, public-only files, held collections,
and staff picks. The tour mode is checked at 390, 768 and 1440px.

**As built:** collections live at `/u/<login>/c/<slug>`, so a step is
`/u/<login>/c/<slug>/tour/<n>`. A tour has one repository (`tourRepo`), set
by its first file step; later file steps must come from it, and the
repository's page lists the tour. Steps are added on the tour's page by
pasting a GitHub or reader link (a branch is pinned to its current commit);
an "Add to tour" button in the reader is left for later. Nothing of a file
step's code is stored: the step page fetches it at the pinned commit. The
note sheet on phones also covers tablets up to 1024px.

### 5.6 Reader tools (F42–F44) — L

- **F42 File finder:** press `t` in the reader for the ⌘K picker's
  dialog, scoped to the open repository and commit. It reuses `getFileList`
  and `rankPaths`.
- **F43 Symbol outline:** a per-language regex pass over the open file,
  for functions, types, classes and impls. Start with TypeScript, Python,
  Go and Rust, and fall back to nothing. It shows as a side panel on wide
  screens and a sheet on phones. Choosing a symbol selects its first line.
- **F44 History and blame:**
  - History comes from the commits API by path. Blame for the selected
    lines comes from GitHub's GraphQL `blame` with the server token,
    cached by SHA and path.
  - A selection's toolbar gains "History": each commit that touched the
    lines, with "Post this change" opening Write with that commit's diff
    for the file.

**Done when:** tests cover the symbol patterns per language and the
blame-range mapping, and each tool works with the keyboard and on phones.

### 5.7 Maintainer badges (F47) — M

- **Data:** `repoRoles { repoKey, userId, role: "owner" | "member" |
"contributor", checkedAt }`, refreshed weekly.
- **Check:** at post time, for posts about a repository, the server asks
  GitHub whether the author owns it, is a public member of its
  organisation, or is among its top 30 contributors.
- **UI:** an outline badge after the author's name on posts about that
  repository only, with a title such as "Maintainer of tokio-rs/tokio".
  It also appears in the hub's People tab.

**Done when:** tests cover each role, the weekly refresh, and that a
badge never shows on posts about other repositories.

**As built:** the check runs when a post about a repository is published
(the posts trigger), not only at post time from the client, so a held post
that is released is checked too. A pair (repository, person) is asked once
a week however much they post. The owner is matched by GitHub account id,
not login, so a renamed account keeps its badge. When GitHub doesn't
answer, the last answer stays and the pair is due again in an hour. Roles
come from the server token (`GITHUB_API_TOKEN`), never the author's own.
Older posts are covered by the `repoRolesBackfill` migration.

### 5.8 Reading activity (F48) — M

- **Data:** `readEvents { userId, repoKey, path, at }`, recording at most
  one event per file per hour, and `users.readingActivityPublic`.
- **Profile:** when on, a "Recently read" section lists repositories and
  files.
- **Settings:** a switch for the profile section, and a "Clear reading
  history" button. Suggestions (F5) use reads privately; clearing removes
  them there too.

**Done when:** tests cover the default (off), who can see the section,
clearing, and the hourly de-duplication.

### 5.9 Watch alerts and digest (F50) — M

- **Watch alerts:** a followed repository's new top-level posts create at
  most one notification per repository per day, for example "5 new posts
  about tokio-rs/tokio". The alert is built by the fan-out job that
  already runs.
- **Digest:** a weekly cron writes one "This week in repositories you
  follow" notification linking to `/digest/<week>`. The page shows the
  top posts per followed repository and per followed topic, read with
  the viewer's rules.
- **Settings:** switches for each kind.

**Done when:** tests cover the daily cap, the digest's visibility rules,
and the switches.

## Order

5.0 first. Then 5.6 (F42 and F43 are small and build on what exists),
5.1, 5.4, 5.3, 5.9, 5.2, 5.5, 5.7 and 5.8. Each slice runs typecheck,
lint, tests and the build; gets checked at 390, 768 and 1440px in light
and dark; updates ROADMAP, DESIGN, ARCHITECTURE, LAUNCH and HANDOFF; and
is one commit.

## Migrations

None are expected. New tables start empty, and new fields are optional.
F30 adds an optional `posts.original`, which existing rows satisfy.
Any backfill (for example `repoRoles` for existing posts) is an internal
action that LAUNCH lists for the owner to run.
