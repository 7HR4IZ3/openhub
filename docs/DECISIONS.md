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
| **Flat comments** | Threads add complexity before there is conversation to thread. |

### Deferred (not deleted from the vision)

AI explanations, notifications, follows and a personalised feed, quote posts,
bookmarks and lists, communities, moderation tools (reporting, blocking),
private repositories, other providers (GitLab, Codeberg), bounties and
sponsorships. See `docs/ROADMAP.md`.

## Open questions

1. GitHub App instead of an OAuth app, once private repositories return?
2. Launch domain and trademark review.
3. Billing provider if premium features happen.
