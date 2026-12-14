# GitHub integrations (F55)

The owner asked for four integrations (8.1 to 8.4) and the first three of
the smaller ideas (8.5 to 8.7). None of them writes to GitHub or asks for a
new scope: they read public data with the person's own token when they
have one (`convex/githubTokens.ts`), else the server token, and the
browser still never talks to GitHub.

| Issue | What                                  | Reads from GitHub                                                 |
| ----- | ------------------------------------- | ----------------------------------------------------------------- |
| 8.1   | Bring your GitHub network             | `/users/{login}/following`, `/users/{login}/followers`            |
| 8.2   | Stars shape your feed                 | `/users/{login}/starred`                                          |
| 8.3   | A "Discuss on OpenHub" README badge   | nothing new (the repository's public check)                       |
| 8.4   | File a GitHub issue from a discussion | nothing: a link to GitHub's new-issue form                        |
| 8.5   | Releases in the Following feed        | `/repos/{o}/{r}/releases/latest` for followed repositories, daily |
| 8.6   | Import a gist as an original snippet  | `/gists/{id}`, your own public gists only                         |
| 8.7   | A Sponsor link on owner pages         | `hasSponsorsListing` in the owner page's GraphQL query            |

## 8.1 Bring your GitHub network

**At sign-up.** Creating an account schedules `network.onJoin`. It reads up
to 500 people the newcomer follows on GitHub and up to 500 who follow them,
and matches both against members by GitHub id (`users.by_githubId`, which
survives login changes).

- **People you follow.** The matches are kept on a `githubImports` row (at
  most 200 ids). The home feed shows "People you follow on GitHub are here"
  with each of them ticked; you untick anyone, then Follow. Nothing is
  followed until you press it, and only people on your stored list can be
  followed this way, at most 50 at once, for one follow from the rate
  limit. Dismiss hides the card. Unfollowing someone on GitHub later never
  unfollows them here.
- **People who follow you.** Each member who follows the newcomer on GitHub
  gets a `joined` notification: "Ana Lima, whom you follow on GitHub,
  joined OpenHub", with Follow. Sent once, at sign-up.
- **Later joiners** are covered by the same notice: when someone joins,
  everyone here who follows them on GitHub hears about it.

**Members from before F55** see "Find people you follow on GitHub" on the
same card, which runs the scan (`network.scan`) without announcing them.
A scan can run again after a day.

**Privacy.** Settings → Privacy gets "Let people who follow me on GitHub
find me here" (`users.githubFindable`, on unless turned off). Off, you are
left out of other people's lists and nobody is told you joined. The
`joined` notification is an alert kind, so Settings → Alerts can turn it
off. Blocks, suspensions and mutes apply as everywhere.

## 8.2 Stars shape your feed

The same scan reads up to 300 repositories the person starred (public
ones, as GitHub lists them) onto the `githubImports` row as repo keys.

- **For you** ranks posts about starred repositories higher, like
  repositories you follow but weaker.
- **The network card** offers "Repositories you starred have discussion
  here": starred repositories with posts that you don't follow yet, ticked,
  with Follow.

## 8.3 "Discuss on OpenHub" badge

`/badge/<owner>/<repo>` answers an SVG badge in the shields.io style:
"OpenHub" on ink and "discuss" (or "<n> posts") on amber. Only for public
repositories; anything else gets a grey "OpenHub | not found". Cached for
an hour. The repository header's menu gets "README badge", which copies the
Markdown: `[![Discuss on OpenHub](<site>/badge/o/r)](<site>/repos/o/r)`.

## 8.4 File a GitHub issue from a discussion

A post that quotes a repository's code gets "Open an issue on GitHub" in
its menu. It opens `github.com/<o>/<r>/issues/new` with a title from the
post's first line and a body holding the post's link and the GitHub
permalink of the quoted lines at their commit, which GitHub shows as the
code itself. It is a plain link: OpenHub sends nothing and needs no scope.

## 8.5 Releases in the Following feed

A daily job reads the latest release of each repository at least one
member follows (`repoStats`) and keeps the newest per repository
(`releases`: tag, name, date, link, and the tag before it). The Following
feed opens with up to three releases from the past week of repositories
you follow, each with "Discuss", which opens the reader's comparison
between the previous tag and this one, where any file's change can be
posted (a diff post, F12). _As built: the comparison rather than Write,
since a release changes many files and a diff post holds one._

## 8.6 Import a gist as an original snippet

Write's original snippet (F30) takes a gist link. The server reads the
gist and fills in its first file's name, language and text, only if the
gist is public and is the signed-in person's own: an original snippet is
the author's own code, so someone else's gist can't become one.

## 8.7 Sponsor link

The owner page's GraphQL query asks for `hasSponsorsListing`; when it is
true the header shows "Sponsor" (an outline heart) linking to
`github.com/sponsors/<login>`.

## Not now

- Two-way follow sync, and following anyone automatically.
- A browser extension for the link swap.
- Anything that writes to GitHub (opening the issue for you, stars).
