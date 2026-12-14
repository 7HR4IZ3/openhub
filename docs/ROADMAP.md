# Roadmap

Features are numbered **F1–F52** so plans, issues and commits can refer to
them. The plan for each phase, with the data model and the build order, is in
[`docs/plans/`](plans/README.md).

## v2.0: the core loop (shipped)

- [x] GitHub sign-in (Convex Auth, identity only)
- [x] Repository search, trending this week, open-by-link
- [x] Code reader: persistent file tree, README rendering, syntax-highlighted files, commit-pinned views
- [x] Line selection with shareable `#L10-L24` permalinks
- [x] Posts about code: server-verified excerpts pinned to a commit
- [x] Text posts with a small Markdown subset
- [x] Home feed, profile feed, per-repository discussion
- [x] Likes and comments, live via Convex
- [x] Responsive layout (phone, tablet, desktop) and light/dark themes
- [x] Production deployment on Vercel and Convex with GitHub sign-in

## v3: a social network for code

### Phase 0: foundations

Not user-facing. Phase 0 makes the rest safe to build: posts schema v3,
replies as posts, likes moved into reactions, write triggers for counts, rate
limiting, background fan-out, a visibility check shared by every read, and
moderator roles. See
[`plans/phase-0-1.md`](plans/phase-0-1.md).

- [x] 0.1 One write path with triggers
- [x] 0.2 Rate limiting
- [x] 0.3 Post model v3 and migrations. Remaining: once
      `migrations:runAll` has finished in production, make the v3 fields
      required and drop `likes` and `comments`.
- [x] 0.4 Visibility and soft delete
- [x] 0.5 Roles and suspension
- [x] 0.6 Background job queue
- [x] 0.7 Test harness for components

### Phase 1: social core

- [x] **F1 Follow people.** Follow and unfollow, follower and following counts and lists.
- [x] **F2 Follow repositories.** Posts about followed repositories reach your feed.
- [x] **F3 Feed tabs.** _Following_ (chronological) and _For you_ (ranked by engagement and your reading).
- [x] **F6 Mute and block.** Mute users, repositories and words. Blocking hides both ways and stops interaction.
- [x] **F8 Reposts and quote posts.** Repost to followers; a quote post embeds the original card with its code.
- [x] **F19 Bookmarks.** Private saves and a Bookmarks page.
- [x] **F23 Reactions.** Reactions replace likes: one reaction per person per post, from a small code-flavoured set: love, idea and bug (clean and mind-blown were dropped in Phase 4). Moved up from phase 5, because it changes the data model.
- [x] **F21 Threaded replies.** Replies are posts: they can be reacted to and carry their own code (Write with `?replyTo=`).
- [x] **F49 Notifications.** Reactions, replies, reposts, quotes, follows and mentions, grouped, live, with unread counts.
- [x] **F51 Reports and moderation.** Report posts and users, a moderation queue, spam limits for new accounts.

### Phase 2: conversation and snippets

Planned in [`plans/phase-2.md`](plans/phase-2.md).

- [x] **F10 Several snippets in one post.** Compare implementations side by side.
- [x] **F11 Threads.** Chain your own posts into a walkthrough, each with its own snippet.
- [x] **F20 Bookmark folders.** Organise bookmarks into named folders.
- [x] **F22 Line comments on posts.** Reply about specific lines of a post's snippet.
- [x] **F24 "Answered" for questions.** Mark a question post and accept the reply that answered it.
- [x] **F26 Save snippets.** Save a selection from the reader to your library without posting.
- [x] **F27 Snippet collections.** Public or private collections with their own pages.
- [x] **F28 Notes on snippets.** A private Markdown note on each saved snippet.
- [x] **F33 Fork a snippet.** Start a new snippet from someone else's, credited to the original.

### Phase 3: discovery

- [x] **F4 Follow topics and languages.** Mapped from repositories' GitHub topics and language. _(Followed topics reach Following and rank higher in For you.)_
- [x] **F5 Suggested people.** Maintainers of what you read, and authors you engage with. _(Also people who post about the repositories and topics you follow.)_
- [x] **F34 Trending on OpenHub.** Most-discussed repositories and posts over 24 hours and 7 days.
- [x] **F35 Search posts and people.** Full-text search beside repository search.
- [x] **F36 Topic and language pages.** `/t/rust`: top posts, active repositories, people. _(Tabs Latest, Top, Repositories and People; the ranked lists cover 30 days and refresh hourly.)_
- [x] **F37 Explore filters.** Language, stars, recently active, has discussion, good first read (3b.5).
- [x] **F39 Repository hub.** Top posts, most-discussed files (a heatmap on the tree), active people, followers.
- [x] **F40 Readable picks.** Small, well-structured repositories for learners.
- [x] **F41 Discussion markers in the reader.** Lines that posts quote are marked in the gutter; open the thread in place.
- [x] **F46 Richer profiles.** Bio, links, pinned post, top languages, and Posts, Replies, Snippets, Collections and Likes tabs. _(Top languages come from the person's public GitHub repositories and can be hidden; Likes are private unless the person makes them public. Both are set on `/settings/profile`, with the bio and website. Snippets stay a private library at `/snippets`, so profiles have no Snippets tab.)_

### Phase 4: rich posts and reach

Planned in [`plans/phase-4.md`](plans/phase-4.md).

- [x] **F9 Image and video attachments.** Up to four images or one short clip. (Images in Phase 4a, without captions; video, up to 60 seconds, in 4b.)
- [x] **F12 Diff posts.** Quote a commit or a comparison between two refs as a diff. (One file per post, up to 300 diff lines.)
- [x] **F13 Suggested-change posts.** "Here's how I'd write it", side by side with the original lines.
- [x] **F14 Drafts and scheduling.** Autosaved drafts and scheduled publishing.
- [x] **F15 Edit window.** Edit text for 10 minutes, marked as edited; quoted code never changes.
- [x] **F16 Polls.** With an optional snippet per option. (Polls in Phase 4a; a snippet per option in 4b.6.)
- [x] **F17 Mentions and hashtags.** `@login` notifies, `#topic` links, `owner/repo` auto-links. (GitHub links open in the reader; bare `owner/repo` text is not linked, since phrases like "and/or" would match.)
- [x] **F18 Writing aids.** Markdown preview, and a quick picker to quote another file. (Preview in Phase 4a; the ⌘K picker in 4b.)
- [x] **F31 Snippet images.** "Copy as image": a styled PNG of a snippet, from a post's menu or the reader's selection.
- [x] **F32 Embeds.** Embed a post card, with its pinned code, in blogs and docs.
- [x] **F52 Share cards, RSS and GitHub URL swap.** Open Graph images and RSS feeds (done in Phase 4a). Swap `github.com` for OpenHub's domain in any GitHub repository, folder or file URL to open it in the reader, keeping the line range (done in Phase 4b). The browser extension planned here was dropped in December 2026: the URL swap gives the same shortcut without store reviews or upkeep whenever GitHub's pages change.

### Owner's requests (December 2026)

- [x] **Post cards on one edge.** Text, code, attachments and actions share one left edge; no second row of reactions on a post's page.
- [x] **One composer.** The same form for posts, replies and edits, with a single code field for repository, file and lines.
- [x] **Write uses the code field.** For a part's code, a poll option's code and the change panel's Edit tab. Excerpts have a labelled Edit / Discard button.
- [x] **Reader.** Tap-to-range on phones, a branch and tag picker (F45), comparing branches and forks (`/repos/o/r/compare/base...head`), and posting a section of a diff.
- [x] **Several ranges in one excerpt.** Lines 4–7 and 15–19 of one file in one card, with the lines between them a tap away (20 at a time). Up to 6 ranges and 150 lines; line comments, Save and Suggest stay single-range in the reader.
- [x] **App-like feel.** Installable (manifest, icons, home-screen shortcuts), loading screens on every main route so a tap answers at once, a tab bar that lights on tap and scrolls to the top when tapped again, press feedback, no grey tap flash or double-tap delay, no zoom into fields on iPhone, and status-bar padding when installed. An offline page (a service worker) is left for later.

### Phase 5: depth and retention

Plan: [`plans/phase-5.md`](plans/phase-5.md). It starts with 5.0, fixes for what the Phase 4 performance work cost.

- [ ] **F7 Feed tuning.** Hide someone's reposts; see less of a repository.
- [x] **F25 View counts.** Reach for authors only. _(A card counts once per tab session after a second at least half visible; signed-out readers count when `OPENHUB_SERVER_SECRET` is set. Only the author sees the eye and number.)_
- [x] **F29 "This code changed" alerts.** Saved snippets compare against the branch's latest version. _(Checked daily; a notification links to the saved and current lines side by side, with "Save at" the new commit and "Post this change". Each kind of alert can be turned off in Settings → Alerts.)_
- [x] **F30 Original snippets.** Gist-style code that isn't from a repository, clearly labelled. _(A post or thread part carries either a repository's code or its author's own, labelled "Not from a repository" everywhere it is shown.)_
- [x] **F38 Curated tours.** "How Redis works in 6 files": ordered files with notes. _(A collection marked Tour: file steps pasted as links and pinned to a commit, read one step at a time at `/u/<login>/c/<slug>/tour/<n>` with the note beside the code and `[` / `]`. Admins pick tours for Explore; a repository's page lists its public tours.)_
- [ ] **F42 Quick file finder.** Press `t` to jump to any file.
- [x] **F43 Symbol outline.** Functions and types in the open file. _(TypeScript and JavaScript, Python, Go, Rust, Java and Ruby; found per line by `lib/outline.ts`.)_
- [x] **F44 History and blame.** Who last changed these lines, quotable as a diff post. _(A file's commits from the file bar, blame from the selection toolbar; each commit opens the file as it was or a diff post of its change.)_
- [x] **F45 Branch and tag picker.** Switch refs from the reader's path bar. _(Built early, on the owner's request.)_
- [x] **F47 Maintainer badges.** Verified maintainers and top contributors of a repository. _(A shield after the author's name on their posts about that repository only, and in its People tab: accent for the owner or a public member of the owning organization, grey for a top-30 contributor. Checked when they post, again weekly.)_
- [ ] **F48 Reading activity.** Opt-in "recently read" on your profile.
- [x] **F50 Watch alerts and digest.** New discussion on followed repositories, and a weekly in-app digest. No email. _(At most one alert a day per followed repository, counting its posts; on Mondays "Your week" links to `/digest/<week>`. Both can be turned off in Settings → Alerts.)_

### GitHub owner pages

Plan: [`plans/github-owners.md`](plans/github-owners.md). Owner's answers: the recommended address (`/repos/<owner>`) and profiles that link to it rather than embed it; Activity (6.5) waits.

- [x] **F53 GitHub owner pages.** _(Overview with the profile README and pinned or popular repositories, Repositories with a finder and filters, a person's contribution calendar and public activity, an organization's public members, and On OpenHub: their repositories discussed here, tours and the newest posts.)_

### Tagging people

Plan: [`plans/tagging.md`](plans/tagging.md). Owner's answers: members only, no prefilled replies, 7.1 and 7.2 now.

- [x] **F54 Tagging people.** Typing `@` suggests people, with the people in a reply's conversation first, in every post field, then public collections and tours (which start notifying). _(Topic suggestions, 7.3, wait.)_

### Landing page

- [x] **Landing page, mark and README.** Signed-out visitors meet `/welcome` at `/` until they choose to look around. A new mark (a highlighted line that becomes a speech bubble) for the icon, wordmark and app icons; a README with screenshots.

### GitHub integrations

Plan: [`plans/github-integrations.md`](plans/github-integrations.md). Owner's answers: all four, and the first three smaller ideas (no browser extension).

- [x] **8.1 Bring your GitHub network.** People you follow on GitHub who are here, to follow in one tap; people who follow you on GitHub hear that you joined. _(Read at sign-up, or with "Find people" once a day for earlier members; a card on the home feed with everyone ticked. "Findable from GitHub" in Edit profile opts out of both; the "joined" alert can be turned off.)_
- [x] **8.2 Stars shape your feed.** Posts about repositories you starred rank higher in For you; starred repositories with discussion are suggested. _(Up to 300 public stars, read with the network; ×1.2 in For you, below a follow's ×1.4; the same card lists up to 10 discussed ones to follow.)_
- [x] **8.3 "Discuss on OpenHub" badge.** An SVG badge for a repository's README. _(`/badge/<owner>/<repo>`: "discuss" or the post count, grey "not found" for anything GitHub doesn't show as public; "README badge" in the repository header copies the Markdown.)_
- [x] **8.4 Open a GitHub issue from a discussion.** Prefilled with the post's link and the quoted lines' permalink. _(In the post menu of any post quoting a repository's code or a change: GitHub's new-issue form with the post's first line as the title, and the post link, each quoted range at its commit, a suggestion as a code block, or the change's compare link as the body.)_
- [x] **8.5 Releases in the Following feed.** New releases of repositories you follow, with "Discuss". _(Read daily, stable releases only; up to three from the past week open the Following feed. "Discuss" opens the reader's comparison with the release before, where any file's change can be posted.)_
- [x] **8.6 Import a gist** as an original snippet (your own public gists). _(The link button beside Upload in "your own code" takes a gist link; the server reads it and fills in the first file's name, language and text.)_
- [x] **8.7 Sponsor link** on owner pages with a GitHub Sponsors listing. _(Asked of GitHub's GraphQL with the server token, cached a day; no server token, no link.)_

### Launch readiness

- [x] **Security pass 1.** Open redirect after sign-in, tour steps from repositories gone private, reactor lists on hidden posts, security headers.
- [x] **Security pass 2.** Dot segments refused in GitHub API paths, gist imports rate limited, a malformed Origin no longer errors.
- [x] **UI pass 1.** AA contrast for `ink-3`, link names, keyboard-scrollable code, landmarks, 24px targets, the @ picker's ARIA, underlined README links.
- [x] **UI pass 2.** Visible focus in the file tree and all bordered fields; local-time tooltips after hydration; no overflow at 320px.
- [x] **Search and link previews.** A site share card, `metadataBase`, canonical links, robots.txt, a sitemap, `noindex` on private pages and previews, and `WebSite` structured data.
- [x] **Embed links on X.** An embed's address pasted on X, LinkedIn or Slack unfurls into the post's large card and opens the post.
- [x] **Tour library.** Fifty written tours of well-known public repositories across ten areas (languages, databases, systems, networking, web, graphics and games, tools, machine learning, security, algorithms), seeded by the owner's account; `/explore/tours` lists every public tour with area filters, open to signed-out visitors. Advertised as a strip of picks at the top of Explore and in the home feed, a "Take a tour" button for signed-out visitors, and a Tours section on the landing page.
- [x] **Tour editor.** The owner drags steps by their handle (mouse, pen or touch) or moves them with the arrow keys, edits a note by clicking it, sees a pasted link's file and first lines before adding it, can pick the lines in the reader and send them back with "Add to tour", and readers get "Continue at step k" on the tour's page.
- [x] **Tour step reader.** A strip of tappable segments under the tour's bar (done, current, read ahead and unread look different; a plain bar past 40 steps), "Step 3 of 8" opens an outline of every step with titles from the notes, read steps remembered on the device, swiping the phone sheet for Next and Back, "Show the lines" to return to the step's range, and a short pulse of the lines on arrival.
- [x] **Tour steps unfold in place.** On a tour's page each file step's card has a chevron that shows its lines under the note, coloured, with real line numbers, fetched once at the step's commit; a whole file shows its first 60 lines and "Open in the reader".

## Carried over

- **AI explanations.** Explain a selection or a file with cited lines, using
  `@convex-dev/agent`. Answers are read-only and never posted automatically.
- Communities and lists, private repositories through a GitHub App, more
  providers (GitLab, Codeberg), maintainer analytics.
