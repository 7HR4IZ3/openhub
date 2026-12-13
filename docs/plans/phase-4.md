# Phase 4 plan: rich posts and reach

Phase 4 makes posts more expressive and lets them travel beyond OpenHub.
The roadmap lists eleven items. This plan builds the ones that need no new
service (4a) and leaves the rest for Phase 4b.

**In (4a):** the edit window (F15), hashtags and GitHub links (F17, the
rest of it), a Write preview (F18, in part), polls (F16), drafts and
scheduled posts (F14), suggested changes (F13), diff posts (F12), images
(F9, images only), and share cards and RSS (F52, in part).

**Later (4b):** the GitHub URL swap (F52), "Copy as image" (F31), embeds
(F32), video (F9), the ⌘K file picker (F18), and a snippet per poll option
(F16), planned in [`phase-4b.md`](phase-4b.md). The browser extension
(F52) was dropped in favour of the URL swap.

## Decisions

1. **No new services.** Images use Convex file storage, which is part of the
   Convex deployment we already run; this is recorded in `DECISIONS.md`.
   Share cards are rendered by Next.js (`next/og`). Scheduled posts use the
   Convex scheduler.
2. **Code is still quoted, never typed in.** A diff is fetched from GitHub
   by the server at full SHAs. A suggested change stores the server-fetched
   original next to the author's proposal, and is always labelled as a
   suggestion: the proposed code is the author's text, not the repository's.
3. **Edits change text only.** A post's code, poll and images never change.
   For 10 minutes after posting, its author can edit its text. Earlier
   versions are kept and shown.
4. **One vote, final.** A poll has 2–4 options and runs from 1 hour to 7
   days. A vote can't be changed. Results show once you've voted, when the
   poll closes, or to its author.
5. **Images:** up to 4 per post, PNG, JPEG, WebP or GIF, at most 8 MB each,
   no captions. Uploads not attached to a post within a day are
   deleted.
6. **Public output only.** Share cards and RSS read posts as a signed-out
   visitor would, so held, removed and suspended content never leaves.

---

### 4.1 Edit window (F15) — S

- **Schema:** `posts.editedAt` (optional) and `posts.edits` (optional, the
  previous texts with their times, newest last, at most 5).
- **Mutation:** `posts.edit({ postId, body })`:
  - only the author, within 10 minutes of `createdAt`, not removed;
  - the same length, emptiness and new-account link rules as posting;
  - updates `searchText`, and notifies only people newly mentioned;
  - at most 5 edits.
- **View:** `PostView.editedAt`.
- **UI:**
  - "Edit" (pencil) in your own post's "…" menu while the window is open.
  - It opens an inline editor in the card: a textarea, × and ✓.
  - An edited post shows a small pencil after its time; on the post's page it
    opens the earlier versions (`posts.edits`).

**Done when:** tests cover someone else's post, a late edit, a removed post,
the edit limit, search text, and mentions only for new names.

**As built:** `tests/edits.test.ts`. The edited mark is a clock with a back
arrow (`HistoryIcon`), not a pencil, because the quote count already uses a
pen. The Edit item reads the time when the "…" menu opens, so it disappears
once the window has passed; the server checks again. The × and ✓ buttons
moved to `components/ui/edit-actions.tsx`, shared with snippet notes.

### 4.2 Hashtags and GitHub links (F17) — S

- **Hashtags:**
  - `#topic` in a post's prose (not in code) links to `/t/<topic>`.
  - The tag has the topic rules (lowercase letters, digits, hyphens; at
    least one letter, so `#123` isn't a tag).
  - A top-level post's hashtags are written to `postTags` as `t:<topic>`,
    with `from: "text"`, alongside its repository's tags (10 in all).
  - An edit rewrites the text tags.
- **GitHub links:** a link to a GitHub file, folder or repository opens in
  the reader instead (`parseGitHubBlobUrl`), keeping its line range.
- **Helpers** in `lib/source.ts`: `extractHashtags`, shared by the server and
  the Markdown renderer.

**Done when:** tests cover hashtags in code (ignored), numbers (ignored),
the 10-tag cap with repository tags, and re-tagging on edit.

**As built:** `tests/hashtags.test.ts`. `#` after a letter, digit, `&`,
`/` or `#` doesn't start a tag, so anchors, entities and `C#` stay text.
Edits re-tag the whole post (`deletePostTags` then `addPostTags`) rather
than tracking which tags came from the text. Bare GitHub links are shown
shortened. `tags:backfill` re-tags posts with code only, so text posts
written before this slice keep no hashtag tags.

### 4.3 Write preview (F18, part) — S

- An eye toggle in Write shows each part as it will be published (Markdown,
  mentions, hashtags and the quoted code), and toggles back to editing.

**As built:** an eye in Write's bottom row (`write-form.tsx`). Each part
shows its rendered text, then its code as a feed card shows it (tabs for
several excerpts), then the quoted post. The + and the add-code field hide
while previewing.

### 4.4 Polls (F16) — M

- **Schema:**
  - `posts.poll`: `{ options: { text, votes }[], closesAt, total }`.
  - `pollVotes { postId, userId, option }`, indexes `by_post_user` and
    `by_post`.
  - A trigger on `pollVotes` keeps the counts.
- **Writing:** Write has a poll toggle. It adds 2–4 option fields (each up
  to 50 characters) and a duration row (1h, 1d, 3d, 7d). A poll can't be a
  reply, a question or a thread part. It can carry code.
- **Mutation:** `polls.vote({ postId, option })`: signed in, not suspended,
  can see the post, the post isn't held or removed, before `closesAt`, once.
- **View:** `PostView.poll`: options with counts (null until results show),
  `total`, `closesAt`, `closed` and `viewerVote`.
- **UI:**
  - Before voting: one outline row per option.
  - After voting: bars with percentages, your choice with a check.
  - Under the options: the total and the time left, or "Final results".

**Done when:** tests cover one vote, a closed poll, hidden counts, a blocked
voter, a held post, and option validation.

**As built:** `convex/polls.ts`, `components/posts/poll.tsx`,
`tests/polls.test.ts`. Authors can't vote in their own polls (they see the
results from the start). Options must differ, ignoring case. A scheduled
`polls.close` marks the poll closed so open pages update at once.

### 4.5 Drafts and scheduled posts (F14) — M

- **Drafts:**
  - `drafts { userId, bodies, search, context, updatedAt }`, index
    `by_user` (newest first, at most 20 per person).
  - Write saves the open draft to the server a second after you stop typing,
    and still keeps the tab copy it has today.
  - A drafts button in Write lists your drafts, to open or delete.
  - Publishing deletes the draft.
- **Scheduled posts:**
  - `scheduledPosts { userId, parts, quoteOfId, question, runAt, jobId,
    status, error }`, index `by_user`.
  - Parts hold text and source coordinates only.
  - At `runAt`, an action publishes them through the same path as Publish:
    it fetches the code then, checks limits and suspension, and records any
    failure as `status: "failed"` with the error.
  - Up to 10 pending per person; they can be cancelled.
  - Write has a clock button with a native date-time field, from 5 minutes to
    30 days ahead. They are listed with drafts.

**Done when:** tests cover the draft cap, scheduling, cancelling, publishing
at the time, and a failure that is recorded rather than lost.

**As built:** `convex/drafts.ts`, `convex/scheduledPosts.ts`,
`components/posts/drafts-view.tsx`, `tests/drafts.test.ts`. Drafts and
scheduled posts share a page, `/compose/drafts`, opened from Write's
header. A published scheduled row is deleted rather than kept with a
status, so only pending and failed ones remain. `publish` and
`publishThread` now call `publishAs` and `publishThreadAs`, which the
scheduled action shares. A scheduled post can carry a poll; its clock
starts when it is published.

### 4.6 Suggested changes (F13) — M

- **Source kind:** `{ kind: "suggestion", ...lines source, proposed }`.
  - The original lines are fetched by the server, like any excerpt.
  - `proposed` is the author's code: up to 200 lines and 12,000 characters.
- **Writing:** "Suggest a change" in the reader's selection toolbar and on a
  post's code. Write shows the original, and a code field prefilled with it.
- **Rendering:** a line diff (`diffLines` in `lib/source.ts`, an LCS on
  lines) in the post's code card, with a "Suggested" label. The card links
  the original lines to the reader, like any excerpt.

**Done when:** tests cover the fetched original, the proposal limits, and
the diff helper.

**As built:** `tests/suggestions.test.ts`. Rather than a new source kind,
a `lines` source gains an optional `proposed`, so markers, line comments,
search and tags keep working on the original lines without changes.
Suggestions show as a plain-text diff (not syntax-highlighted) so the
proposal never looks like repository code. Proposals live in Write's tab
copy, not in server drafts.

### 4.7 Diff posts (F12) — L

- **Source kind:** `{ kind: "diff", owner, repo, baseSha, headSha, path,
  patch, additions, deletions }`.
  - The server fetches `GET /repos/{o}/{r}/compare/{base}...{head}`, or
    `GET /repos/{o}/{r}/commits/{sha}` when there is no base.
  - It keeps one file's `patch`, capped at 300 lines.
  - Public repositories and full SHAs only.
- **Writing:**
  - Paste a GitHub commit or compare link in Write's link field.
  - The Next.js server lists the changed files (`lib/github.ts`). Pick one.
- **Rendering:** a unified diff with added and removed lines tinted, and a
  header with the file, `+n −m` and both commits.

**Done when:** tests cover a commit, a compare, a missing file, a private
repository, and the size cap.

**As built:** `tests/diffs.test.ts`, `components/posts/diff-card.tsx`. The
change is stored as `posts.diff`, not as a source kind, so every place that
reads `sources` as quoted lines (markers, line comments, the library) is
unchanged. A post has code or a change, never both. A link's refs are pinned
to full SHAs on the compose page before anything else (`?change=` only
accepts full SHAs), and `publish` fetches the patch again in a Convex
action; the client sends only owner, repo, both SHAs and the path. A patch
over 300 diff lines is refused rather than cut, so a post never shows half
a change. A change goes on a single post: no threads, and no scheduling,
since the clock button is hidden while one is attached.

Later, at the owner's request, Write gained a change panel: **Compare**
(repository, base, head; a head in a fork as `fork-owner:branch`, which
compose resolves in the fork and checks is public) and **Edit** (a link to
lines that opens straight into the suggestion editor, so a custom change
is the generated diff of what you type). The cross-fork compare format
follows GitHub's documentation and was not tried against the live API.

### 4.8 Images (F9, images only) — M

- **Uploads:**
  - `media.uploadUrl` is a mutation with a rate limit: 40 a day, 10 for new
    accounts.
  - `uploads { userId, storageId, createdAt }` records who uploaded what.
- **Publishing:**
  - A post takes `images: { storageId, alt }[]`.
  - The server checks each one: it is your own upload, the system table
    shows the right type and size, and its alt text is 1–1,000 characters.
  - It then marks the upload as used.
- **Cleanup:** a daily cron deletes unused uploads older than a day. Deleting
  a post deletes its images.
- **UI:**
  - Write has an image button; each image shows a preview, a required alt
    field and ×.
  - Posts show a grid of 1–4 images, opening a lightbox dialog.
  - Alt text is shown on an "ALT" badge.

**Done when:** tests cover someone else's upload, a wrong type or size,
missing alt text, the daily limit, and cleanup.

**As built:** `convex/media.ts`, `tests/images.test.ts`,
`components/posts/post-images.tsx`, `components/posts/image-fields.tsx`.
Uploading is three steps: `media.uploadUrl` (spends the `media` limit),
a POST of the file to Convex storage, and `media.register`, which records
the upload as yours. `register` deletes a file of the wrong type or size at
once and returns the reason instead of throwing, since throwing would undo
the delete. Images go on a single post or reply (text, code or a change),
not on threads, polls or scheduled posts: an upload unused for a day is
cleaned up, and a post can be scheduled further out than that. Alt text
was built and then removed at the owner's request: images are attached
without captions or an ALT badge. Text is
still required alongside images. A removed post's view drops its images;
an author's delete removes the files at once, even when the post stays as
a tombstone for its replies. A file uploaded but never registered isn't
tracked; the upload limit bounds how many there can be.

### 4.9 Share cards and RSS (F52, part) — M

- **Open Graph images:** `opengraph-image.tsx` for posts, profiles and
  collections, through `next/og`, in the house style (Newsreader text, the
  code's first lines in Geist Mono). Pages set `generateMetadata` with a
  title and description.
- **RSS:**
  - `/rss/u/<login>`, `/rss/t/<topic>` and `/rss/r/<owner>/<repo>` are route
    handlers that read the newest 30 posts as a signed-out visitor.
  - Each has a `<link rel="alternate">` on its page.

**Done when:** a held or removed post never appears in a card or a feed, and
the routes answer with the right content types.

**As built:** `lib/og.tsx`, `lib/rss.ts`, `tests/rss.test.ts`. Cards are
1200×630 PNGs in the light palette: the author (an initial in a circle, not
their avatar, so the renderer never fetches a remote image), the text in
Newsreader, and the first excerpt's opening lines or the diff's first lines
with their tints. Profiles show the bio and follower counts; collections
their title, description and item count. Anything not public (missing,
removed, held, a private collection) gets the plain card with the tagline.
The fonts are WOFF files from Fontsource in `assets/fonts` (OFL), read from
disk, since `next/og` can't use the WOFF2 files `next/font` serves. Card
and feed routes are `force-dynamic`, so a post removed since is never served
from a stale build; feeds send `s-maxage=600`. Feeds are RSS 2.0 with the
first line of each post as its title and the full text as its description,
and drop characters XML forbids. Profile, topic and repository pages carry
the `<link rel="alternate">`; collections have a card but no feed.

---

## Order

```
4.1 edit ─► 4.2 hashtags ─► 4.3 preview
4.4 polls
4.5 drafts and scheduling
4.6 suggestions ─► 4.7 diffs
4.8 images
4.9 share cards and RSS
```

Each slice ships with its docs updated, all checks run, a commit, and a push
to the working branch and `main`. `docs/LAUNCH.md` lists the settings,
crons and hand checks for each.
