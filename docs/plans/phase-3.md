# Phase 3 plan: discovery

Phase 3 helps people find things on OpenHub itself: posts, people,
repositories and topics. The roadmap lists ten items. This plan builds the
five that use data we already have, and leaves the rest for Phase 3b.

**In:** search (F35), richer profiles (F46, in part), discussion markers in
the reader (F41), trending (F34), and topic and language pages (F36).

**Later (3b):** following topics (F4), suggested people (F5), Explore filters
(F37), the repository hub (F39), readable picks (F40), and profile top
languages and Likes.

## Decisions

1. **No new services.** Search uses Convex's built-in full-text search
   indexes. Trending is a Convex cron. Both are recorded in `DECISIONS.md`.
2. **Search covers posts and replies**, after the usual visibility rules.
   Repository search stays on GitHub.
3. **Trending is the same for everyone**, recomputed every 30 minutes and
   stored. It isn't personalised; For you already is.
4. **Topics come from GitHub.** When a post quotes code, the server reads
   the repository's topics and primary language and tags the post with them
   (`postTags`). Old posts get tags through a backfill action the owner runs
   by hand.
5. **Reader markers are exact.** A line is marked when a post quotes it at the
   commit being read. Posts about the same file at other commits are listed
   in the panel but not marked, because their lines may have moved.

---

### 3.1 Search posts and people (F35) — M (done)

- **Schema:**
  - `posts.searchText` (optional): the body, then each source's
    `owner/repo` and path. It has a search index `search_text` with no
    filter fields. It is written on insert.
  - `users.searchText`: the login and name, with search index `search_text`.
    It is written at sign-in.
  - Migrations `postsSearchText` and `usersSearchText` fill older rows.
- **Queries:**
  - `search.posts({ q, paginationOpts })` runs the results through
    `toVisibleViews` (LIST), so removed, held, blocked and suspended posts
    never show.
  - `search.people({ q })` returns up to 20 people, leaving out blocked pairs
    and suspended accounts.
  - Queries are trimmed to 100 characters; an empty query returns nothing.
- **UI:** Explore with a query shows tabs Posts, People and Repositories
  (`?q=…&tab=`). Posts is the default tab. Repositories is today's GitHub
  search. A pasted GitHub link still jumps straight to the reader.

**Done when:** tests show that removed, held and blocked content never
appears, that suspended people are hidden, and that replies are found.

*As built:* `searchText` also lists the owner and repo as separate words,
so a repository name matches on its own. A query that looks like a
repository search (`owner/repo`, or `language:`, `topic:`, `stars:`,
`user:` or `org:`) opens on the Repositories tab.

### 3.2 Richer profiles (F46, part) — M (done)

- **Fields:**
  - `users.bio`: plain text, up to 160 characters.
  - `users.website`: an `https://` URL, shown with `rel="nofollow ugc"`.
  - `users.pinnedPostId`: one of your own top-level posts, or null.
  - Set with `users.updateProfile` and `users.pin`.
- **Tabs:**
  - Posts, with the pinned post first and marked with a pin.
  - Replies, through `posts.repliesByAuthor` (`by_author_kind` with
    `isReply` true).
  - Collections.
  - They are route tabs: `/u/x`, `/u/x/replies`, `/u/x/collections`.
- **Editing:** your own profile has an Edit profile icon button that opens a
  dialog. Your own post's "…" menu has Pin to profile, or Unpin.

**Done when:** tests cover the length and URL checks, pinning someone else's
post or a reply (refused), and a pinned post that is later removed (hidden).

*As built:* Collections moved from the Connections tabs to the profile
tabs. The website shows without `https://`. On phones, GitHub and Sign out
on your own profile are icons only.

### 3.3 Discussion markers in the reader (F41) — M (done)

- **Table:** `codeRefs { repoKey, path, commitSha, startLine, endLine,
  postId }` with indexes `by_file` `["repoKey", "path"]` and `by_post`.
  - The posts trigger writes one row per source on insert, and deletes them
    when the post is deleted.
  - Migration `codeRefsBackfill` fills them for existing posts.
- **Query:** `codeRefs.forFile({ owner, repo, path, sha })` reads the newest
  200 refs to the file and keeps the posts the viewer can see. It returns:
  - the line ranges quoted at this commit, each with its post ids;
  - the posts, each flagged as at this commit or another.
- **UI:**
  - Quoted lines get an accent dot in the gutter.
  - The file bar has a speech-bubble count button. It opens a side panel on
    desktop, or a bottom sheet on phones, listing the posts.
  - Clicking a marked line number filters the panel to that line's posts.

**Done when:** tests cover posts the viewer can't see (not counted), a
deleted post (its refs are gone), and ranges at another commit (listed, not
marked).

*As built:* marked lines reuse the post page's `data-commented` style (an
accent line number and a thin rule) rather than a dot. Besides the file
bar's count, the selection toolbar shows a count for the selected lines
that opens the panel filtered to them. Clicking a marked line number
selects it as usual, and that count is the way into its posts.

### 3.4 Trending (F34) — S (done)

- **Table:** `trending { kind: "post" | "repo", rank, postId?, repoKey?,
  owner?, repo?, score, posts? }` with index `by_kind_rank`.
- **Cron:** `trending.refresh` runs every 30 minutes. It reads the newest
  3,000 top-level posts from the last 7 days, skipping removed and held
  posts and suspended authors.
  - **Posts:** the top 30 from the last 24 hours, by `ranking.score` with
    no viewer signals.
  - **Repositories:** the top 15 over 7 days, by distinct posts plus their
    replies.
  - It replaces the stored rows in one mutation.
- **Query:** `trending.get()` applies the viewer's visibility and mutes to
  the stored posts.
- **UI:** Explore without a query shows "Trending" (5 posts, then More) and
  "Most discussed repositories" above the GitHub picks.

**Done when:** tests cover the ranking order, the exclusions, and the
viewer's mutes and blocks.

*As built:* the cron runs an action, `trending.refresh`, that reads the
posts through `trending.scan` 200 at a time, because one transaction can't
read 3,000 posts that each carry up to 24,000 characters of code. The
ranking is pure (`trendingPosts`, `trendingRepos` in `convex/ranking.ts`).
A repository row keeps the owner and name as the newest post spells them.
`trending.get` also drops repositories the viewer has muted. The headings
are "Trending" and "Most discussed", and More is a chevron with a count.

### 3.5 Topic and language pages (F36) — M (done)

- **Data:**
  - `fetchRepoMeta` also returns `topics` and `language`.
  - `postTags { tag, postId }` with indexes `by_tag` and `by_post`. A tag is
    `t:<topic>` or `l:<language>`, lowercased. A post gets at most 10 tags.
  - Tags are written on publish from the first source's repository, and the
    posts trigger deletes them with the post.
  - `tags.backfill` is an internal action the owner runs once. It fetches
    each tagged repository's metadata a single time.
- **Pages:**
  - `/t/<topic>` and `/lang/<language>` show posts with the tag, newest
    first, under a header with the tag and the number of recent posts.
  - Topic chips link to these pages: on the repository header (from
    GitHub) and on a post's page (from its tags).

**Done when:** tests cover tagging on publish, deletion, and that tag pages
follow the visibility rules.

*As built:* `fetchSources` saves each repository's tags in a small
`repoTags` table, and the posts trigger copies them onto the new post, so
every publishing path tags posts without passing tags around. `postTags`
also stores `at`, the post's time, so backfilled tags sort with the rest
(index `by_tag ["tag", "at"]`). Only top-level posts are tagged. The
trigger's helpers live in `convex/tagWrite.ts` to avoid an import cycle.
The header count is "N posts · 30d". The repository header's language links
to its page.

---

## Order

```
3.1 search ─┐
3.2 profiles├─ independent
3.3 markers ┘
3.4 trending
3.5 topics
```

Each slice ships with its docs updated, all checks run, a commit, and a push
to the working branch and `main`. `docs/LAUNCH.md` lists the migrations,
crons and hand checks for each.

## Status and handoff (2026-12-13)

Done and pushed to `main`:

- 3.1 Search (`62c0a81`).
- 3.2 Richer profiles (`943856a`).
- 3.3 Discussion markers, first pass (`aa4eff0`).
  - Built: `convex/codeRefs.ts` (`addCodeRefs`, `deleteCodeRefs`, `forFile`),
    the `codeRefs` table, posts-trigger hooks, migration `codeRefsBackfill`
    in `runAll`, and `tests/code-refs.test.ts`.
  - UI: `components/reader/discussions-panel.tsx` and the changes in
    `code-viewer.tsx`. Marked lines reuse the `data-commented` style, an
    accent line number with a thin rule, instead of a dot. The file bar has
    a count button. The selection toolbar has a count for the selected
    lines, which opens the panel filtered to them. Raw and Wrap are icon
    buttons.

3.3 was finished in the next session: build, visual check at 390, 768
and 1440px in light and dark (with a temporary `zz-preview` page), and docs.

3.4 Trending, 3.5 Topics and the UI pass are done (see "UI pass" below).

The UI pass follows the owner's request: "a sleek feel, using texts only
when absolutely necessary, else predominantly buttons and icons, or icons
with texts". Use outline icons only. Active state is colour plus a heavier
stroke (`components/ui/action-icons.tsx`). Keep the post action row as it
is.

Notes for the next session:

- `convex/_generated/api.d.ts` is edited by hand when a module is added,
  because there is no Convex deployment here. Add an import line and an
  `api` entry the way existing modules do. So far: bookmarks, snippets,
  collections, search, codeRefs.
- Build with
  `NEXT_PUBLIC_CONVEX_URL=https://ci-placeholder.convex.cloud npm run build`.
- Format with `npx prettier --print-width 120`.
- Mock posts (`PostView`) now need `pinned`.
- Commit with a focused message. Push to the working branch and to `main`.
- Don't open PRs or run production migrations. The owner runs those (see
  `docs/LAUNCH.md`).

## UI pass (done)

- Navigation glyphs stay outlined: active is the accent and a 2.4 stroke,
  not a fill. The phone tab bar is icons only. The file tree's folder lost
  its tinted fill.
- Every "Show more" / "Load more" is one accent chevron (`ShowMore`).
- Inline snippet editors cancel with × and save with a check; the link
  field in Write adds with +; the line-comment panel replies with an icon.
- "Explore repositories" buttons are a search glyph and "Explore".
- Explore: the intro paragraph is gone; "Start here" pills, "New this week"
  and Trending all use `SectionTitle` (accent glyph, serif title).
- Post actions: at the owner's request, two rows instead of one packed
  row. Reactions first, aligned left; then Reply and Repost on the left,
  Bookmark and Share on the right. Buttons are at least 36px.
- Kept as text, because an icon would be ambiguous: tab names, Follow,
  Discuss, dialog actions (Cancel / Save / Report), moderation actions,
  Unblock / Unmute, and empty states.

