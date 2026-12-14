# Plan: GitHub owner pages (F53)

Proposed December 2026, on the owner's request. Scheduled the same month:
the owner took the recommended answers to questions 1 and 2, and asked
for 6.5 after seeing the rest.

Today a repository's header shows its owner's name as plain text, and
OpenHub has profiles only for people who signed up (`/u/<login>`). This plan
adds a page for **any GitHub user or organization**: who they are, their
public repositories, what they pinned, a user's contribution graph and an
organization's public members, plus what OpenHub people say about their
code. It answers "who made this, and what else did they make?" without
leaving the reader.

**In:** an owner page at `/repos/<owner>`, its Overview, Repositories,
Contributions (users), People (organizations) and On OpenHub tabs, and links
to it from everywhere an owner's name appears.

**Out:** anything private (private repositories, private organization
members, private contribution details); writing to GitHub (following,
starring, sponsoring; OpenHub's token has no write scopes); GitHub
achievements and sponsors; searching GitHub users from Explore's People tab
(a later issue). Activity feeds (pushes, pull requests) are 6.5, optional.

## Decisions

1. **The address mirrors GitHub.** `github.com/<owner>/<repo>` is
   `/repos/<owner>/<repo>` here, so `github.com/<owner>` becomes
   `/repos/<owner>`. It uses the reader's wide frame, like the repository
   pages beneath it. `/u/<login>` stays the OpenHub profile; the two link
   to each other when the GitHub account has joined. (Open question 1.)
2. **Public data only, read the way the public sees it.** All calls go
   through `lib/github.ts` on the Next.js server; nothing reaches the
   browser but rendered data. Profile, repository, pinned-item and
   contribution calls use the **server token** (`GITHUB_API_TOKEN`), never
   the viewer's own: a viewer's token can see more about their own account
   (private repositories, private contribution details), and the page must
   show everyone the same public view. Repository lists are filtered to
   `private === false` as well, in case an endpoint ever returns more.
3. **Cached by GitHub's pace, not per request.** Profiles and repository
   lists are revalidated hourly, pinned items and profile READMEs every 6
   hours, contribution calendars every 6 hours (`next: { revalidate }`, as
   the reader already does). An owner page costs at most 4 REST calls and
   2 GraphQL queries when cold, and none when warm.
4. **GraphQL needs a token.** Pinned items and the contribution calendar
   exist only in GitHub's GraphQL API, which refuses anonymous calls (as
   blame does, F44). Without `GITHUB_API_TOKEN`, pinned items fall back to
   the most-starred repositories and the Contributions tab says it needs
   one. No new service, table or secret is added.
5. **OpenHub data stays in Convex.** The On OpenHub tab reads top-level
   posts by a `repoKey` prefix range (`github:<owner>/` up to the next
   character) on the existing `posts.by_repo_kind` index, capped at 500
   posts and grouped by repository, so no new index or table is needed.
   If owners grow past that cap, a per-repository post counter (a sharded
   counter, as for views) is the follow-up. Whether the account is an
   OpenHub member comes from `users.by_login_lower`.

## Slices

### 6.1 Owner page and Repositories — M

- **GitHub:** `getOwner(login)` from `/users/{login}`, which answers for
  users and organizations (`type`): avatar, name, bio, company, location,
  blog, followers and following (users), public repository count, created
  date. `listOwnerRepos(login, type, { sort, page })` from
  `/users/{login}/repos?type=owner` or `/orgs/{org}/repos?type=public`,
  30 a page, sorted by last push (default), stars or name. A filter row
  narrows by language and hides forks and archived repositories; a "Find a
  repository" field searches within the owner via
  `search/repositories?q=user:<owner> <text>` (rate limited; the field
  waits for 3 characters and 300ms).
- **Page:** `app/(reader)/repos/[owner]/page.tsx` (the folder has only
  `loading.tsx` today). The header has the avatar (square for
  organizations, round for users), the name in Newsreader, `@login` in
  mono, the bio, and a meta line with company, location, website, joined
  date and follower counts. When the account is on OpenHub, an "On
  OpenHub" pill links to `/u/<login>` with OpenHub's Follow button beside
  it. "View on GitHub" is an outline icon. Repositories are `RepoRow`s,
  with OpenHub post counts as on Explore, and "Show more" loads the next
  page.
- **Links in:** the owner in the repository header links here; Explore's
  search sends `github.com/<owner>` and a bare `@owner` here; OpenHub
  profiles get a GitHub icon linking to `/repos/<login>`.
- A missing account is a 404; a suspended or flagged GitHub account (GitHub
  answers 404 or 451) is the same.

**Done when:** tests cover the query-parameter parsing (sort, page,
filters), the owner-link targets, and that private repositories are
dropped. The page is checked at 390, 768 and 1440px in light and dark.

**As built:** the type filter mirrors GitHub's (All, Sources, Forks,
Archived) rather than separate fork and archived switches. A listing is
read 100 at a time and filtered as it comes, so language and type need no
search; only "Most stars" and the finder use search (`needsSearch`). "Show
more" adds `?page=n` and shows up to 300; past that the finder is the way
in. A bare `@owner` in Explore doesn't redirect, since it may be an OpenHub
member: the People and Repositories tabs get an "owner on GitHub" row
instead; `github.com/<owner>` and `https://<openhub>/<owner>` (the URL
swap) do open the page. A company such as "@vercel" links to that
organization's page. Links in READMEs and posts to `github.com/<owner>`
are left as GitHub links for now.

### 6.2 Overview: profile README and pinned — M

- **README:** for users, `README.md` of `<login>/<login>`; for
  organizations, `profile/README.md` of `<org>/.github`. It is rendered with
  `MarkdownDoc` (sanitized, links resolved against that repository, tables
  as fixed in the reader).
- **Pinned:** GraphQL `pinnedItems(first: 6, types: REPOSITORY)` on the
  user or organization, as cards in two columns from 768px: name, two lines
  of description, language dot, stars and forks. Without a token, the six
  most-starred public repositories, labelled "Popular repositories" as
  GitHub does.
- The Overview is the default tab; with neither a README nor any
  repositories it says the account has nothing public yet.

**Done when:** tests cover choosing the README location by account type,
and the pinned-or-popular fallback.

**As built:** the README is read on the profile repository's default
branch, so its links and images use that branch rather than a SHA; the
repository is checked to be public first. Popular repositories come from
search (`fork:false`, by stars, six). GitHub's language colours only come
with GraphQL, so popular cards (and cards when there is no token) show a
neutral dot. A pinned repository of another owner shows its full name.

### 6.3 Contributions (users) — M

- **GitHub:** GraphQL `contributionsCollection(from, to)` →
  `contributionCalendar { totalContributions weeks { contributionDays {
date contributionCount contributionLevel } } }`, a year at a time. A
  year picker lists the years since the account was created. Only the
  calendar's counts are shown: GitHub already includes private
  contributions in those counts only when their owner chose to show them,
  and never says where they were made.
- **UI:** a 53×7 grid of 11px squares with 3px gaps and month labels,
  coloured with five steps of the accent (`--accent` at 0, 25, 50, 75 and
  100% over `--sunken`) in both themes, and "1,234 contributions in the
  last year" above it. On phones the grid scrolls sideways and opens
  scrolled to the most recent week. Each square has a `title` ("4
  contributions on Mar 3"), and a screen-reader summary gives the total
  and the busiest month.
- Below the grid: the repositories they pushed to most that year
  (`commitContributionsByRepository(maxRepositories: 5)`), public ones
  only, linking to the reader.
- Organizations have no Contributions tab.

**Done when:** tests cover laying out a year into weeks and months
(including years that start mid-week and leap years) and choosing the
colour step. The grid is checked at 390px scrolled to the end, and in dark
mode.

**As built:** the year picker lists GitHub's `contributionYears` (years
with contributions), not every year since the account was created. A
month is labelled over the first column whose Sunday falls in it, and a
label under three columns from the next is dropped. The colour step is
GitHub's own quartile. Without a server token the tab says so and links to
GitHub. "Most commits" drops private repositories even though the server
token can't see them.

### 6.4 People and On OpenHub — S

- **People (organizations):** `/orgs/{org}/public_members`, 30 a page, as
  avatar rows linking to `/repos/<member>`, with an "On OpenHub" mark for
  members who joined. Private members are never listed (that endpoint
  doesn't return them).
- **On OpenHub (everyone):** the owner's repositories that have posts
  here, busiest first, with their post counts, from one Convex query
  over `posts.by_repo_kind` by `repoKey` prefix (decision 5); then
  the newest posts about them (one page, read with the viewer's
  visibility rules: blocks, mutes, held and removed posts). Public tours
  of their repositories (F38) are listed here too.

**Done when:** tests cover the `repoKey` prefix range (an owner named `ab`
does not match `abc`'s repositories) and that held posts and blocked
authors don't appear.

**As built:** `owners.discussion` returns the repositories and the 20
newest posts in one query; posts by people the viewer blocked or muted are
left out, but still count. A repository's count shows "+" when the 500-post
cap was reached. Tours come from `tours.forOwner`, a range over
`collections.by_tour_repo`. People rows mark members on OpenHub through
`users.joined`, read on the server without the viewer. On phones the four
tabs scroll sideways, and the shared `Tabs` now opens with the active tab
in view.

### 6.5 Activity (optional) — S

`/users/{login}/events/public` (GitHub keeps 90 days): pushes, pull
requests opened and merged, releases and new repositories, grouped by day,
each linking into the reader (a push opens the commit's diff, as History
does). Hidden for organizations.

**As built:** the events are read with the server's token only, 100 a
page while pages come back full (three at most, GitHub's 300), cached for
30 minutes; events GitHub marks private are dropped. `groupActivity`
(`lib/owners.ts`) groups by UTC day, newest first, and folds a day's
pushes to one branch into one item from the oldest push's `before` to the
newest head. GitHub has trimmed push payloads (no commit list or count),
so the count and the last commit's message show only when sent. A push
opens the compare view `before...head` (a new branch, with no `before`,
opens its tree at the head); a pull request opens its two ends at full
SHAs, a fork's head as `owner:sha`; a release opens its tag; a new
repository opens it. The compare view already reads and posts from each
changed file, so no separate "post" action was added. Stars, forks,
comments and issues aren't shown.

## Order and size

6.1 first (it is the page everything else hangs on), then 6.2 and 6.3,
which are independent, then 6.4. About two weeks of slices in total; 6.5
only if the owner wants it after seeing the rest.

## Open questions for the owner (answered)

Answered December 2026: 1, `/repos/<owner>`; 2, link only; 3, after 6.1–6.4
(then yes, and it is built).

1. **Address:** `/repos/<owner>` (recommended, mirrors GitHub) or a
   separate prefix such as `/gh/<owner>`?
2. **OpenHub profiles:** should a member's `/u/<login>` show their
   contribution graph too, or only link to `/repos/<login>`?
   (Recommended: link only, so OpenHub profiles stay about OpenHub.)
3. **Activity (6.5):** wanted?
