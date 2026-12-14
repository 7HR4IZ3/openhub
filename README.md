<p align="center">
  <img src="app/icon.svg" width="72" height="72" alt="">
</p>

<h1 align="center">OpenHub</h1>

<p align="center">
  <b>A social network for reading code.</b><br>
  Read any public repository, select the lines that matter,<br>
  and talk about them with the people who wrote them.
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="public/landing/reader-dark.webp">
    <img src="public/landing/reader-light.webp" width="880" alt="The OpenHub reader with lines 14 to 22 of a file selected and the action bar open">
  </picture>
</p>

OpenHub is a social layer on top of GitHub. Every post that quotes code is
pinned to an exact commit, path and line range, and the server fetches the
lines from GitHub itself, so a quote can't be altered and private code can't
be posted. GitHub stays the source of truth; OpenHub is where the
conversation happens.

## The loop

**Read.** A fast, quiet reader for any public repository: folders, rendered
READMEs, highlighted source, a symbol outline, history and blame, any
branch or tag, comparisons, and ⌘K to jump to a file. On a phone, tap a
line and then another to select a range.

**Select and post.** Quote one range or several from a file, a diff
between commits or branches, a suggested change, or code of your own that
isn't from a repository. Add images, a video or a poll, or write a thread
where every part carries its own code.

<table>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="public/landing/post-p1-dark.webp">
        <img src="public/landing/post-p1-light.webp" alt="A post quoting lines 14 to 18 of a parser, with reactions">
      </picture>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="public/landing/post-p2-dark.webp">
        <img src="public/landing/post-p2-light.webp" alt="A question about the same lines">
      </picture>
    </td>
  </tr>
</table>

**Discuss.** Replies, comments on single lines, questions with accepted
answers, and three reactions (love, idea, bug). Maintainers wear a badge on
posts about their own repositories. Type `@` and the people already in the
thread come first.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="public/landing/mention-dark.webp">
    <img src="public/landing/mention-light.webp" width="520" alt="The mention picker: people in the conversation first, then people you follow">
  </picture>
</p>

## And around it

- **Change one word.** Replace `github.com` with OpenHub's address in any
  GitHub link (a file, folder, branch, commit, comparison or profile) and
  it opens here, at the same lines.
- **Owner pages.** Every GitHub user and organization has a page: pinned
  repositories, the profile README, contributions, activity, and what people
  here have said about their code.
- **Collections and tours.** Save excerpts into collections, or lead
  readers through a codebase one file at a time.
- **Alerts.** Know when code you saved changes upstream, and get a weekly
  digest of the repositories you follow.
- **Sharing.** Share cards, copy as image, embeds and RSS.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="public/landing/owner-dark.webp">
    <img src="public/landing/owner-light.webp" width="880" alt="An owner page with the profile README and pinned repositories">
  </picture>
</p>

The people and projects in these screenshots are fictional.

## Stack

Next.js 16 (App Router) · Convex (data, auth, realtime) · Convex Auth
(GitHub) · Shiki · Tailwind CSS 4 · Radix · Vercel

## Getting started

```bash
npm install
npx convex dev   # creates a dev deployment and writes .env.local
npm run dev
```

Set `NEXT_PUBLIC_CONVEX_URL` and the GitHub OAuth variables first. The
[Setup guide](docs/SETUP.md) has the full list. Before pushing, run
`npm run typecheck`, `npm run lint`, `npm test` and `npm run build`.

## Docs

- [Setup](docs/SETUP.md)
- [Architecture](docs/ARCHITECTURE.md): routes, data model, trust boundaries
- [Design](docs/DESIGN.md): tokens, type, layout, the mark and the landing page
- [Roadmap](docs/ROADMAP.md)
- [Decisions](docs/DECISIONS.md)
- [Launch checklist](docs/LAUNCH.md)
- [Product vision](docs/PRODUCT_SPEC.md): the long-term picture

## Scope

OpenHub is not a code host. It never writes to repositories, runs code, or
stores more than the short excerpts that posts quote. Only public
repositories can be quoted, and a person's GitHub token never reaches the
browser.
