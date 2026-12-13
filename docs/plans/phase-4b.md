# Phase 4b plan: reach and richer posts

Phase 4a shipped the posts that need nothing but Convex and GitHub (see
[`phase-4.md`](phase-4.md)). Phase 4b finishes Phase 4: the ways a post
travels off OpenHub, and the post kinds that were left over.

**In:** the GitHub URL swap (F52), "Copy as image" (F31), embeds (F32),
video (F9), the ⌘K file picker (F18), and a snippet per poll option (F16).

**Out:** the browser extension (F52), dropped in December 2026 in favour
of the URL swap.

## Decisions

1. **No new services.** Snippet images and embeds are rendered by Next.js,
   and videos go to Convex file storage, like images.
2. **Code is still fetched by the server at a full SHA.** A snippet image
   is drawn from a stored post's excerpt, or from lines the server fetches
   at a full commit of a public repository. Embeds read stored posts. A
   poll option's code is fetched at publish time from coordinates, like any
   excerpt. The browser never sends code and never calls GitHub.
3. **Only public output leaves OpenHub.** Images and embeds read posts as a
   signed-out visitor does, so held, removed and suspended content never
   shows, and private repositories are refused.
4. **Only the embed route can be framed.** Every other page sends
   `frame-ancestors 'self'`, which also stops clickjacking.
5. **One video per post, up to 60 seconds and 50 MB**, MP4 or WebM. A post
   has images or a video, not both. The browser reads the length from the
   file; the server checks type and size from the `_storage` table, since
   Convex can't read a video's length.

---

### 4b.1 GitHub URL swap (F52) — S

Change `github.com` to OpenHub's domain in a GitHub URL and land in the
reader: `https://github.com/tokio-rs/tokio/blob/master/tokio/src/lib.rs#L10-L20`
becomes `https://<openhub>/tokio-rs/tokio/blob/master/tokio/src/lib.rs#L10-L20`.

- **Mapping** (`readerPathForGitHub(segments)` in `lib/source.ts`, shared
  with `readerUrlForGitHub`):
  - `/<owner>/<repo>` → the repository;
  - `tree/<ref>/<path>` → the folder; `blob`, `blame` and `raw` → the file;
  - `commit/<sha>` and `compare/<a>...<b>` → Write with the change
    (`/compose?link=`), which pins it and lists its files;
  - anything else in a repository (issues, pulls, actions…) → the repository;
  - GitHub's own top-level pages (`orgs`, `settings`…) and OpenHub's own
    routes → 404.
- **Route:** a root catch-all route handler,
  `app/[owner]/[repo]/[[...rest]]/route.ts`, answers with a 307 redirect.
  The `Location` has no fragment, so the browser keeps `#L10-L20`. Nothing
  is fetched in the redirect; the reader shows its usual not-found page for
  a private or missing repository.
- **Known gaps:** an owner named like an OpenHub route (`u`, `t`, `posts`,
  `explore`, …) can't be swapped. A ref with a slash is read as its first
  segment, as in the reader. A bare `/<owner>` is a 404.

**Done when:** tests cover each kind of link, reserved names, unsafe paths
and `.git`, and `docs/LAUNCH.md` has a hand check in a real browser.

**As built:** `swapTarget` in `lib/source.ts`, `tests/hashtags.test.ts`.
`OPENHUB_ROUTES` refuses paths under OpenHub's own top-level routes
(`/explore/x`), in case Next.js falls through to the catch-all when a
static route has no such child. `/<owner>/<repo>/tree` or `blob` with no
ref opens the repository. Checked against a production build: a file link
with `#L10-L20` lands on the reader with the fragment kept in Chromium,
and GitHub's own pages and a bare owner answer 404. No UI changed, so there
was nothing to check at 390, 768 or 1440px.

### 4b.2 Copy as image (F31) — M

- **Renderer:** `CodeImage` in `lib/og.tsx`: the excerpt's repository,
  path and lines in a header, then the code, highlighted with Shiki's light
  theme (tokens drawn as coloured spans), on the paper ground with the
  OpenHub mark. Width 1200; height follows the lines (up to 60).
- **Routes** (PNG, `force-dynamic`):
  - `/posts/<id>/code/<n>/image`: a post's nth excerpt, read as a signed-out
    visitor;
  - `/api/code-image?owner&repo&sha&path&start&end`: lines the server
    fetches at a full SHA from a public repository (the reader's
    selection). Bad coordinates or a private repository answer 404.
- **UI:** "Copy as image" in a post's "…" menu (one per excerpt when there
  are several) and an outline image icon in the reader's selection toolbar.
  Both write the PNG to the clipboard (`ClipboardItem`, given a promise so
  Safari accepts it) and fall back to a download. The icon becomes a check.

**Done when:** tests cover line clamping and the token-to-span layout, and
a held or removed post's image is refused.

**As built:** `lib/code-image.ts`, `tests/code-image.test.ts`,
`components/posts/share-items.tsx`. The post route is
`/posts/<id>/code/<n>` (no `/image` suffix). Lines are cut at 74 characters,
the width of the panel; the image's footer gives the full range even when
rows are cut. The reader route takes up to 120 lines (the selection limit)
and draws the first 60. The held, removed and hidden checks live in the
route, as for share cards, and are a hand check rather than a test, since
the tests don't run Next.js routes. On phones the selection toolbar's
Discuss lost its label to make room for the new icon. Checked at 390, 768
and 1440px in light and dark with a preview page; GitHub answered 403 from
the build sandbox, so the reader route's fetch was not tried end to end.

### 4b.3 Embeds (F32) — M

- **Route:** `/embed/posts/<id>`, a server-rendered card with no app shell:
  the author, the text, the first excerpt highlighted on the server (or the
  diff), counts, and "View on OpenHub". It reads as a signed-out visitor; a
  post that isn't public shows "This post is unavailable".
- **Headers** (`next.config.ts`): `/embed/:path*` sends
  `Content-Security-Policy: frame-ancestors *`; every other route sends
  `frame-ancestors 'self'`.
- **Height:** the embed posts its height to the parent (`postMessage`).
  `/embed.js`, a few lines of script, resizes iframes whose source is ours.
- **UI:** "Copy embed code" in a post's "…" menu copies an `<iframe>` and
  the script tag.

**Done when:** tests cover the embed snippet builder, and a held, removed
or suspended author's post renders as unavailable.

**As built:** `lib/embed.ts`, `lib/embed-code.ts`, `public/embed.js`,
`tests/embed.test.ts`. The embed is a route handler that returns plain
HTML rather than a React page: the root layout would have opened a Convex
socket in every embed, and Next.js refuses `react-dom/server` in route
handlers. Post text therefore goes through unified (`remark-parse`,
`remark-gfm`, `remarkLinks`, `remark-rehype`, `hast-util-sanitize`,
`hast-util-to-html`, now direct dependencies), sharing `POST_ELEMENTS` and
`remarkLinks` with the app (`lib/post-markdown.ts`). It shows the first
excerpt (with "+N files"), a suggestion as a plain diff, a diff post,
images, poll results once public, and the quoted post. The unavailable
check is in the route and is a hand check. Checked in a host page at 390,
768 and 1440px, light and dark, with mock posts; the resize script grew
each frame to fit.

### 4b.4 Video (F9, video) — M

- **Uploads:** `media.register` also accepts MP4 and WebM up to 50 MB.
  `uploads.kind` records image or video.
- **Publishing:** a post takes `video: { storageId, durationMs }` or
  `images`, never both. `checkVideo` checks the upload as `checkImages`
  does; a stated length over 60 s is refused.
- **Rendering:** a 16:9 frame with `<video controls playsInline
preload="metadata">`, in the images' rounded frame.
- **Write:** the image button accepts one video too; the preview shows the
  video with its length and ×.

**Done when:** tests cover type, size, length, mixing with images, and
someone else's upload.

**As built:** `tests/images.test.ts` ("videos"). Rather than a new
`posts.video` field and new arguments on every publish path, a video is an
entry in `posts.images` with `durationMs`, and `uploads` gained no `kind`:
the `_storage` content type says which it is. So a post has up to four
images or one video, checked in `checkImages`; the view gives each entry
`durationMs` (null for images). A stated length up to 60.5 s passes, to
allow for rounding. The picture button takes both, titled "Add images or
a video". Embeds play the video (their CSP now allows `media-src https:`).
Checked at 390, 768 and 1440px in light and dark with a generated clip;
playing from Convex storage, and seeking in particular, wasn't tried.

### 4b.5 ⌘K file picker (F18) — M

- **Listing:** `/api/repos/<owner>/<repo>/files?sha=` lists a public
  repository's files at a commit through the git trees API (recursive,
  cached by SHA, capped at 20,000 entries, `truncated` flagged).
- **Picker:** ⌘K (Ctrl+K) in Write, or a search icon in its bottom row,
  opens a dialog: the repositories already quoted in the post as chips (or
  an `owner/repo` field when there are none), a filter field, and matching
  paths ranked by name match. Enter opens the file in the reader; the
  reader's "Add to post" brings the chosen lines back.

**Done when:** tests cover the ranking helper, and the route refuses bad
names and private repositories.

**As built:** `components/posts/file-picker.tsx`, `getFileList` in
`lib/github.ts`, `rankPaths` in `lib/source.ts`, `tests/file-picker.test.ts`.
The route takes `?ref=` (a full SHA from the post's code, or nothing for
the default branch). The find icon sits on the last part only, since the
reader's "Add to post" adds to the last part. Choosing a file marks the
tab's draft `picking`, so the reader offers "Add to post" even before the
post has code. The route's private-repository refusal is `getRepo`'s, as
for the tree's listings, and wasn't covered by a new test (the tests don't
run Next.js routes). Checked at 390, 768 and 1440px in light and dark
against a local GitHub fixture (`GITHUB_API_URL`), including the keyboard
flow; a GitHub listing over 2 MB won't fit Next.js's fetch cache and is
fetched each time.

### 4b.6 A snippet per poll option (F16, rest) — M

- **Schema:** each `poll.options[]` may carry `source`, a fetched excerpt.
- **Writing:** each option field has the add-code icon, taking a GitHub
  link to lines. Compose pins it (`?o0=`…`?o3=`, like `?s=`) and shows the
  excerpt under the option.
- **Publishing:** the option refs are fetched with the post's own code by
  `fetchSources`, counting towards the post's 4 excerpts and 200 lines.
- **Rendering:** under each option, a compact source card; voting stays a
  tap on the option row.

**Done when:** tests cover the shared limits, a private repository, and the
option view.

**As built:** `tests/polls.test.ts` ("code in poll options") and
`tests/embed.test.ts`. `PollInput.sources` holds each option's coordinates
or null, in option order; `publishAs` fetches them after the post's own
refs in one `fetchSources` call and passes the excerpts to
`insertSourcePost` as `pollSources`. `cleanPoll` refuses option code on any
path that doesn't fetch it (`createText`), suggestions in an option, and
more refs than options. A poll whose only code is in its options is filed
under the first option's repository (`repoKey`), its options' code is
searchable, and it is listed on the quoted files in the reader
(`codeRefs`). Scheduling checks the coordinates and shared limits up front
and fetches when the post runs. Write keeps the poll's texts in the tab's
draft, so they survive the trip through `?link=…&option=n`; removing an
option moves later options' code up, and removing the poll drops its code.
Compose refuses option code beside a change or in a thread. The embed links
each option's file and lines rather than showing the code. Checked at 390,
768 and 1440px in light and dark with mock posts, and the Compose flow
(link, reload, remove, poll off) against a local GitHub fixture with the
sign-in guard lifted for the check.

---

## Order

```
4b.1 URL swap
4b.2 copy as image ─► 4b.3 embeds   (shared server highlighting)
4b.4 video
4b.5 file picker
4b.6 poll snippets
```

Each slice ships with its docs updated, all checks run, a commit, and a push
to the working branch and `main`.
