# Roadmap

## v2.0: the core loop (this rewrite)

- [x] GitHub sign-in (Convex Auth, identity only)
- [x] Repository search, trending this week, open-by-link
- [x] Code reader: directory listing, README rendering, syntax-highlighted files, commit-pinned views
- [x] Line selection with shareable `#L10-L24` permalinks
- [x] Posts about code: server-verified excerpts pinned to a commit
- [x] Text posts with a small Markdown subset
- [x] Home feed, profile feed, per-repository discussion
- [x] Likes and comments, live via Convex
- [x] Responsive layout (phone, tablet, desktop) and light/dark themes
- [ ] Production Convex deployment, GitHub OAuth app and Vercel environment variables (see `docs/SETUP.md`)
- [ ] End-to-end check of sign-in → post → comment on the deployed app

## Next

1. **Notifications** for comments and likes on your posts.
2. **Follows** for people and repositories, with a Following feed.
3. **Discussion on a file.** In the reader, show the posts that quote the
   open file next to the lines they quote.
4. **AI explanations.** Explain a selection or a file with cited lines, using
   `@convex-dev/agent`. Answers are read-only and never posted automatically.
5. **Quote posts and bookmarks.**
6. **Safety:** report, block, mute, and rate limiting with `@convex-dev/rate-limiter`.

## Later

Communities and lists, private repositories through a GitHub App, more
providers, repository signals, maintainer tools.
