# OpenHub

Read open-source code and talk about it with the people who build it.

OpenHub is a social layer on top of GitHub. Browse a repository in a fast,
readable code reader, select a few lines, and post about them. Every post
that quotes code is pinned to the exact commit, path and line range, and the
server fetches the excerpt from GitHub itself. Quotes can't be altered, and
private code can't be posted.

## What works today (v2)

- Sign in with GitHub (identity only, no repository access)
- Search repositories, see what's new this week, or paste any GitHub link to open it
- Read repositories: folders, rendered READMEs, highlighted source, commit-pinned URLs
- Select lines (`#L10-L24`), copy a permalink, or start a discussion
- Home feed, profiles, and a Discussion column on every repository
- Likes and comments, live
- Phone, tablet and desktop layouts; light and dark themes

v2 is a clean rewrite around that one loop. Earlier experiments are in git
history; see [Decisions](docs/DECISIONS.md) for what changed and why.

## Stack

Next.js 16 (App Router) · Convex (data, auth, realtime) · Convex Auth (GitHub) ·
Shiki · Tailwind CSS 4 · Radix · Vercel

## Getting started

```bash
npm install
npx convex dev   # creates a dev deployment and writes .env.local
npm run dev
```

Set `NEXT_PUBLIC_CONVEX_URL` and the GitHub OAuth variables first. The
[Setup guide](docs/SETUP.md) has the full list.

## Docs

- [Setup](docs/SETUP.md)
- [Architecture](docs/ARCHITECTURE.md): routes, data model, trust boundaries
- [Design](docs/DESIGN.md): tokens, type, layout
- [Roadmap](docs/ROADMAP.md)
- [Decisions](docs/DECISIONS.md)
- [Product vision](docs/PRODUCT_SPEC.md): the long-term picture

## Scope

OpenHub is not a code host. It never writes to repositories, runs code, or
stores more than the short excerpts that posts quote.
