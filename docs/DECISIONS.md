# Decisions

## v2 rewrite (December 2026)

The first implementation spread across many partial features (communities,
lists, bounties, sponsorships, analytics, reputation, AI analysis, private
repositories) before the core loop worked well. v2 starts from a clean tree
and does one loop properly: **read code, select lines, post about them,
discuss.** The old code remains in git history before this commit.

### Kept

- Next.js App Router, TypeScript, Convex, Vercel.
- GitHub as the only identity and repository provider at first.
- Code references pinned to provider, repository, commit SHA, path and line range.
- Read-only towards repositories. OpenHub never writes to GitHub or runs code.
- Private code must never enter public surfaces.

### Changed

| Decision | Why |
| --- | --- |
| **Shiki instead of Monaco** for reading code | Server-rendered, fast, readable on phones, and the same highlighter colours the reader and excerpts in the feed. Monaco is an editor, and OpenHub doesn't edit. |
| **Public repositories only** | Removes the encrypted-token store, private caches and a whole class of leak risks. Sign-in asks only for `read:user` and `user:email`. Private repos can come back later with a GitHub App. |
| **Convex Auth 2.x GitHub method** | The current Convex Auth API (components, `setupGithub`, SSR route handlers under `app/auth/*`). The old `convexAuth({providers})` setup no longer applies. |
| **Server re-fetches every quoted excerpt** | A post can't misquote code or smuggle in private source, because the client sends only coordinates. |
| **Editorial + social visual direction** | Serif writing (Newsreader) on a warm paper background, X-like three-column layout, IDE-calm code reader. See `docs/DESIGN.md`. |
| **`GITHUB_API_TOKEN`** instead of `GITHUB_TOKEN` | Avoids picking up unrelated `GITHUB_TOKEN` variables that CI systems and sandboxes set. |
| **Flat comments** | Threads add complexity before there is conversation to thread. *Superseded in v3: replies are posts.* |

### Deferred (not deleted from the vision)

AI explanations, communities, private repositories, other providers (GitLab,
Codeberg), bounties and sponsorships. Notifications, follows, feeds, quote
posts, bookmarks and moderation are now planned for v3. See `docs/ROADMAP.md`.

## v3 plan (December 2026)

The roadmap grows to 52 features (F1–F52) in five phases; see
`docs/plans/`. Decided:

| Decision | Why |
| --- | --- |
| **Replies are posts** | A reply can be reacted to, quoted, reposted and carry code. Threads (F11) and line comments (F22) need this. Existing comments migrate. |
| **Reactions replace likes** | One reaction per person per post, from like, TIL, bug?, clean and mind-blown. A richer signal than a single heart, and every reaction counts as engagement. Existing likes become `like` reactions. |
| **Fan-out on write for the Following feed** | Reads stay one indexed, paginated query. Posting is rare, reading is constant. Mutes and blocks are applied when reading, so they take effect immediately. |
| **No email** | Watch alerts and the weekly digest are in-app only. This avoids adding an email provider and the deliverability and consent work that comes with one. |
| **Original snippets allowed (F30)** | User-authored code, clearly labelled as not from a repository, capped at 200 lines. Every other excerpt is still fetched by the server. |
| **Convex components over hand-rolled infrastructure** | Triggers (convex-helpers), rate limiter, workpool, migrations, aggregate and sharded counter. All run inside Convex, so no new service is added. |
| **First admin** | `ADMIN_GITHUB_LOGINS=7HR4IZ3`. |

## Phase 3: discovery (December 2026)

| Decision | Why |
| --- | --- |
| **Search on Convex search indexes** | Posts and people are searched with Convex's built-in full-text indexes (`search_text` on `posts` and `users`). No search service is added; results stay reactive and pass the same visibility rules as every list. Repository search stays on GitHub. |
| **Trending as a Convex cron** | Trending is the same for everyone, so it is computed every 30 minutes and stored in a table rather than per request. No queue or cache service is added. |
| **Topics from GitHub** | Posts are tagged with their repository's GitHub topics and primary language when published. OpenHub doesn't invent its own taxonomy. |

## Phase 4: rich posts (December 2026)

| Decision | Why |
| --- | --- |
| **Images in Convex file storage** | Images (F9) need an object store. Convex's built-in file storage is part of the deployment already in use: uploads go straight from the browser to an upload URL that a rate-limited mutation hands out, metadata (type, size) is readable in mutations, URLs come out of the same queries that apply visibility, and deleting a post deletes its files in the same system. A separate store (S3, R2, Vercel Blob) would add credentials, a second permission model and a way for files to outlive their posts. PNG, JPEG, GIF and WebP only, up to 8 MB; SVG is refused because it can carry script. |
| **Diffs stored on the post** | A diff post keeps the one file's patch it shows (`posts.diff`), fetched at full SHAs by the server, rather than a new source kind, so everything that treats `sources` as quoted lines stays as it is. |

## After Phase 4b (December 2026)

| Decision | Why |
| --- | --- |
| **Each person's own GitHub token** | Everyone sharing one server token meant one rate limit for all of them, and GitHub's search allows only 30 requests a minute per token, which Compare's suggestions would use up. After sign-in, the browser passes through GitHub's authorize page once more, with the same app and the same scopes (`read:user`, `user:email`), so GitHub doesn't ask again; the callback (`convex/githubTokens.ts`) keeps the token only if it belongs to the account that signed in and reaches no repository. It is stored AES-GCM encrypted with `GITHUB_TOKEN_KEY`, bound to the user's id, deleted on sign-out or when GitHub rejects it, and never sent to a browser: Convex actions read it directly, and the Next.js server asks for it with `OPENHUB_SERVER_SECRET`. Raw file fetches stay anonymous, so private code still can't be quoted. This partly reverses "Public repositories only", which avoided any token store; repositories stay public-only. Without `GITHUB_TOKEN_KEY` nothing changes. |

## Phase 5: depth and retention (December 2026)

| Decision | Why |
| --- | --- |
| **Tours read files where they live (F38)** | A tour's file step stores only where the lines are (repository, full SHA, path, range), checked public when it is added; the step page fetches the file at that commit like the reader does. Storing whole files would copy code into OpenHub that GitHub already serves at a permanent address. A tour has one repository, set by its first file step, so it can be listed on that repository's page with one index. |
| **View counts in a sharded counter (F25)** | A popular post's view count is written by every reader at once, so one number per post in a table would make those writes conflict and retry. `@convex-dev/sharded-counter` spreads each post's count over four documents and runs inside Convex, so no counter service, cache or analytics product is added. Views are batched in the browser (50 ids, one call per 10 seconds) and rate limited per person, or per hashed address for signed-out readers; the address itself never reaches Convex. Only the author sees the number. |

## Operations (December 2026)

| Decision | Why |
| --- | --- |
| **Vercel Web Analytics for page views** | We need to know which pages people visit to judge launch traffic. The app already deploys on Vercel, so its first-party analytics adds no new vendor or credentials: one `<Analytics />` component in the root layout, a script served from the site's own origin (`/_vercel/insights`), no cookies. It records page URLs, which on OpenHub name only public repositories and public profiles. It is not product analytics for maintainers (still deferred) and does not replace author view counts (F25). |

## Open questions

1. GitHub App instead of an OAuth app, once private repositories return?
2. Launch domain and trademark review.
3. Billing provider if premium features happen.
