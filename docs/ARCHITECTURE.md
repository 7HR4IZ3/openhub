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
4. **Post.** *Discuss* opens `/compose` with the selection. The server shows
   the exact excerpt, and publishing re-fetches those lines from GitHub at the
   commit before storing them.
5. **Discuss.** Posts appear in the home feed, on the author's profile and in
   the repository's Discussion column, with likes and comments in real time.

## Directory map

| Path | What lives there |
| --- | --- |
| `app/(social)/` | Feed-style pages that share the three-column shell: home, explore, compose, post, profile |
| `app/(reader)/repos/...` | The code reader (wide shell, no right rail). The repository layout keeps the header and file tree; the page renders the path bar and content |
| `app/api/repos/.../contents` | Folder listings for the file tree (public repositories only) |
| `app/auth/*` | Convex Auth route handlers (sign-in proxy, refresh, sign-out) |
| `app/signin` | GitHub sign-in page |
| `components/shell` | Navigation, account menu, page frame |
| `components/posts` | Post card, source card, composer, comments, feed list |
| `components/reader` | Repo header, file tree (sidebar and phone drawer), file list, code viewer, README renderer |
| `lib/github.ts` | Server-only GitHub REST adapter (`import "server-only"`) |
| `lib/highlight.ts` | Server-side Shiki highlighting for the reader |
| `lib/source.ts` | Pure helpers shared by Next.js and Convex: line ranges, path safety, URL building, language detection |
| `convex/` | Schema, auth, posts, likes and comments |
| `proxy.ts` | Refreshes the session before each request; keeps signed-out users off `/compose` |

## Data model (Convex)

- `users`: `githubId`, `login`, `name`, `avatarUrl`. Created by the Convex
  Auth GitHub method and refreshed on every sign-in.
- `posts`: `authorId`, `body`, `source` (nullable), `repoKey`, `likeCount`,
  `commentCount`. Indexed by author and by repository.
- `likes`: one row per user and post (`by_post_user`, `by_user`).
- `comments`: flat, chronological (`by_post`).

`source` is the pinned excerpt: provider, owner, repo, full commit SHA, the ref
the author was reading, path, start and end line, language, the code text and
the SPDX license. It is written only by the `publishWithSource` action.

Counters are stored on the post and updated in the same mutation as the like
or comment. If like traffic ever creates write contention, move them to
`@convex-dev/sharded-counter`.

## Trust boundaries

- **Code can't be misquoted.** `posts.publishWithSource` takes only
  coordinates (repo, SHA, path, lines). It fetches the file from
  `raw.githubusercontent.com` at that SHA, slices the lines itself, and stores
  the result. The client never supplies code text.
- **Private code can't be posted.** That raw URL serves only public
  repositories without credentials. The action also checks the repo's
  `private` flag when GitHub metadata is available.
- **No user GitHub tokens.** Sign-in asks GitHub for `read:user` and
  `user:email` only. The reader uses an optional server credential,
  `GITHUB_API_TOKEN`, for rate limits on public data. It never reaches the
  browser.
- **Authorization.** Every mutation resolves the user with `getAuthUserId`.
  Deleting checks authorship, and post deletion removes likes and comments in
  scheduled batches.
- **Abuse.** Posts are limited to 4,000 characters and comments to 2,000.
  Quotes are limited to 120 lines and 12,000 characters. Each user can create
  at most five posts a minute.

## Caching

The reader's GitHub calls use the Next.js fetch cache. Commit-addressed
content (`contents`, `readme` at a SHA) is cached indefinitely, because it
can't change. Repository metadata is cached for 5 minutes and branch-to-SHA
resolution for 1 minute. Search is cached for 10 minutes and trending for an
hour. The file tree's listing route sends `Cache-Control` to match: immutable
for a SHA, 60 seconds for a branch. In the browser, the tree keeps every
listing it has loaded for as long as the repository stays open.

## Rendering

- The reader highlights on the server with Shiki, using dual light and dark
  themes through CSS variables. Files over 6,000 lines render as plain text.
- Excerpts in posts highlight in the browser. Shiki and the grammar load on
  demand, and plain text shows until then.
- Post text is a safe Markdown subset (no images or headings). READMEs allow
  sanitized HTML, and their relative links and images are rewritten to the
  reader and to GitHub at the same commit.
