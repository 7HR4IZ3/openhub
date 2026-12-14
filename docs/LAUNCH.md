# Launch checklist

What to configure on the live deployment, what to run after each deploy, and
what to try by hand. `docs/SETUP.md` explains each setting in full; this page
is the list to work through. Keep it current: every change that needs a
setting, a manual step or a hand check adds a line here.

## One-time configuration

### Convex production deployment (dashboard → Settings → Environment Variables)

- [ ] `AUTH_GITHUB_CLIENT_ID` and `AUTH_GITHUB_CLIENT_SECRET`, from a GitHub
      OAuth app whose callback is `<CONVEX_SITE_URL>/oauth/github/callback`.
- [ ] `SITE_URL`: the production origin, plus preview origins if you sign in
      on previews (comma-separated).
- [ ] `GITHUB_API_TOKEN`: a fine-grained token with no repository
      permissions. Without it, quoting code shares GitHub's 60 requests an
      hour.
- [ ] `GITHUB_TOKEN_KEY` and `OPENHUB_SERVER_SECRET`: two long random
      strings (`openssl rand -base64 32`), for people's own GitHub tokens.
      **First** change the OAuth app's callback URL to `<CONVEX_SITE_URL>/oauth`
      (GitHub → Settings → Developer settings → OAuth Apps), or connecting
      fails at GitHub with a redirect error. Leave both unset to keep using
      only the server token.
- [ ] `ADMIN_GITHUB_LOGINS=7HR4IZ3`. The account becomes admin at its next
      sign-in (sign out and in again if it already exists).

### Vercel project (Settings → Environment Variables)

- [ ] `CONVEX_DEPLOY_KEY` (Production): the production deploy key. With it,
      every Vercel build deploys the Convex functions first.
- [ ] `CONVEX_DEPLOY_KEY` (Preview), or `NEXT_PUBLIC_CONVEX_URL` for Preview.
- [ ] `GITHUB_API_TOKEN`: same kind of token, for the reader. Blame (F44)
      uses GitHub's GraphQL API, which refuses calls without a token; with
      neither this nor a person's own token, blame says it needs one.
- [ ] `NEXT_PUBLIC_SITE_URL` (Production), only with a custom domain: for
      example `https://openhub.dev`. Share images, canonical links and the
      sitemap use it; without it they use the Vercel production domain.
- [ ] `OPENHUB_SERVER_SECRET`: the same value as in Convex (Production and
      Preview), if you set `GITHUB_TOKEN_KEY`. View counts (F25) also need
      it, on both sides, to count signed-out readers; without it only
      signed-in views count.

## After each deploy

- [ ] The Vercel build log shows `npx convex deploy` succeeding. If the
      project has no deploy key, run `npx convex deploy` yourself first.
- [ ] Run any pending data migrations:
      `npx convex run migrations:runAll --prod`. It is safe to run again;
      finished ones are skipped.
- [ ] The Convex dashboard's Logs show no errors from the first few
      requests, and the Crons page lists the scheduled jobs (below).

### Migrations and backfills so far

| Change                                                                      | What to run                                                                                                                                                                                                       | Status                            |
| --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| v3 posts, replies, reactions, roles                                         | `migrations:runAll --prod`                                                                                                                                                                                        | run once after the v3 deploy      |
| Phase 2 (threads, line comments, questions, folders, snippets, collections) | nothing: new tables and optional fields only                                                                                                                                                                      | —                                 |
| Phase 3 (search, reader markers)                                            | `migrations:runAll --prod` fills `searchText` on older posts and people, and `codeRefs` for older posts                                                                                                           | run once after the Phase 3 deploy |
| Phase 3 (topics)                                                            | `npx convex run tags:backfill --prod` tags older posts with their repositories' GitHub topics and language                                                                                                        | run once, after the migrations    |
| Phase 4 (edits, hashtags, polls, drafts, scheduling, diffs, images)         | nothing: optional fields and new `pollVotes`, `drafts`, `scheduledPosts` and `uploads` tables. Older text posts' hashtags aren't backfilled. The daily "delete unused image uploads" cron starts with the deploy. | —                                 |
| Phase 3b.1 (topic follows)                                                  | nothing: new `tagFollows` and `tagStats` tables, an optional `feedItems.tag` and its index                                                                                                                        | —                                 |
| Phase 3b.2 (suggested people)                                               | nothing: a new `suggestionDismissals` table                                                                                                                                                                       | —                                 |
| Phase 3b.4 (repository hub)                                                 | `migrations:runAll --prod` fills `fileStats` and `repoPeople` from older posts (it recounts, so it is safe to run again)                                                                                          | run once after the 3b.4 deploy    |
| Phase 3b.5 (readable picks)                                                 | nothing; to fill "Good first reads" before the daily cron, `npx convex run picks:refresh --prod`                                                                                                                  | —                                 |
| Phase 3b.6 (Likes, Edit profile)                                            | nothing: a new `reactions.by_user_kind` index, built on deploy, and optional `users.likesPublic` and `showLanguages`. Everyone's likes start private.                                                             | —                                 |
| Phase 4b (videos, poll options' code, thread parts, own GitHub tokens)      | nothing: optional fields only (`images[].durationMs`, `poll.options[].source`, `scheduledPosts.poll.sources`, `scheduledPosts.parts[].diff` and `.poll`), and new `githubTokens` and `githubConnects` tables      | —                                 |
| F36 (topic and language lists)                                              | nothing: a new `tagRanks` table, filled by the hourly cron or `npx convex run tags:refreshRanks --prod`                                                                                                           | —                                 |
| F47 (maintainer badges)                                                     | `migrations:runAll --prod` runs `repoRolesBackfill`: one check per repository and author of older posts, spread over 30 minutes                                                                                   | run once after the F47 deploy     |

### Scheduled jobs (Convex dashboard → Crons)

- `prune old feed items`, daily at 04:17 UTC.
- `trending`, every 30 minutes (Phase 3). To fill it straight after the
  deploy instead of waiting: `npx convex run trending:refresh --prod`.
- `code you saved changed`, daily at 06:07 UTC (F29). It uses
  `GITHUB_API_TOKEN` on the Convex deployment; without it GitHub allows 60
  calls an hour, fewer than one run makes. To run it once by hand:
  `npx convex run codeChecks:run --prod`.
- `weekly digest`, Mondays at 10:19 UTC (F50), for the week before. To
  send one by hand: `npx convex run digest:sendBatch '{"week":"2026-W50","cursor":null}' --prod`.
- `maintainer badges`, daily at 07:43 UTC (F47): re-checks up to 60 of
  the oldest answers past a week, with `GITHUB_API_TOKEN`. By hand:
  `npx convex run roles:refresh --prod`.
- `topic and language lists`, hourly (F36). To fill the Top, Repositories
  and People tabs straight after the deploy:
  `npx convex run tags:refreshRanks --prod`.

## Hand checks

Use two accounts (A and B) and, for moderation, the admin account. Check a
phone width (390px) and dark mode as you go. Tick each line on the live site
after a deploy that touches it.

### Core loop

- [ ] Sign in with GitHub, sign out, sign in again.
- [ ] Explore → search a public repository → open a file → select lines
      (click, shift-click) → Discuss → post.
- [ ] A private repository's URL is refused in the reader and in Write.
- [ ] The post shows the code pinned to a commit, with a link back to GitHub.

### Phase 1: social

- [ ] A follows B; B gets a notification; B's posts reach A's Following feed.
- [ ] Reactions: pick one, change it, remove it; counts stay right.
- [ ] Reply, quote and repost; undo the repost.
- [ ] `@login` in a post notifies that person.
- [ ] Bookmark a post; it appears in Bookmarks.
- [ ] Follow a repository; new posts about it reach Following.
- [ ] Mute B: B's posts leave A's feeds but stay on B's profile. Unmute.
- [ ] Mute a word and a repository from Privacy settings.
- [ ] A blocks B: neither sees the other's posts, replies or profile actions.
      Unblock.
- [ ] B reports one of A's posts; the admin sees it in `/admin/reports`,
      removes it, then restores it from the Log tab.
- [ ] Suspend B from the queue: B can read but can't post. Unsuspend.
- [ ] A brand-new account posting more than three links is held: only it
      sees the post until the admin approves it.

### Phase 2: conversation and snippets

- [ ] Write a post with code from two files (Add to post from the reader);
      the tabs switch between them.
- [ ] Write a three-part thread; it publishes all at once; "Show this
      thread" appears on the first part in the feed.
- [ ] On a post's page, select lines in its code → Reply: the reply shows
      those lines; the line chips under the code open the comments; the
      `#c-…` link opens them.
- [ ] Ask a question (the ? toggle in Write); B answers; A accepts it: B is
      notified, the answer is pinned, and the question shows a check.
- [ ] Bookmark folders: make one, move a bookmark into it, rename it,
      delete it (the bookmark stays under All).
- [ ] Reader → select lines → Save: the snippet is in Library. Edit its note
      and its lines.
- [ ] Save to library from B's post: the snippet says "from @B". Delete B's
      post: it says "from a deleted post".
- [ ] Make a public collection; add a snippet and a post; reorder them (menu
      and drag on desktop); add item notes. Open it signed out.
- [ ] Make it private: signed out and B both see "isn't available".
- [ ] B saves a snippet from A's public collection: credited "from @A".
- [ ] B reports the collection; the admin removes and restores it.
- [ ] A new account's public collection with four links in its description
      is held until approved.

### Phase 3: discovery

- [ ] Search (Explore): posts, people and repositories; results respect
      blocks and mutes; removed posts never show.
- [ ] Profile: edit bio and website; pin a post (it shows first, with a
      pin); tabs Posts, Replies and Collections.
- [ ] Reader: lines that posts quote are marked; the panel lists those
      posts.
- [ ] Trending on Explore fills in within 30 minutes of activity: up to five
      posts with a chevron for the rest, then Most discussed. A muted
      repository and a blocked person's posts don't show in it.
- [ ] Topic and language pages (`/t/<topic>`, `/lang/<language>`) list
      posts about matching repositories; topic chips on a repository and on
      a post link there.
- [ ] After `tags:refreshRanks` (or within the hour), a busy topic's Top
      tab shows its best posts of 30 days, Repositories the most discussed
      ones with post counts, and People who posted most with Follow. A
      blocked person and a muted repository are missing for you but not
      for others; a held post drops out of Top at once.
- [ ] Quote code from a repository with GitHub topics: the new post's page
      shows its language and topic chips at once. A reply with code has
      none.
- [ ] After `tags:backfill`, an older post about a tagged repository shows
      on that topic's page.

### UI pass

- [ ] Post actions are two rows: reactions on the left above; Reply and
      Repost on the left, Bookmark and Share on the right below. A post with
      large counts still fits at 390px.
- [ ] The bottom tab bar shows icons only; the open tab is blue with a
      heavier stroke. No icon is filled anywhere.
- [ ] Long lists (replies, notifications, people, collections) end in a
      chevron that loads more.

### Phase 4: writing

- [ ] Edit a post within 10 minutes from its "…" menu: the text changes in
      place, a clock mark appears after the time, and on the post's page
      the mark lists the earlier text. After 10 minutes the menu has no
      Edit. Adding an @mention in an edit notifies only the new name.
- [ ] `#topic` in a post links to its topic page, and the post is listed
      there; editing the hashtag moves it. `#123` and hashtags in code stay
      plain text.
- [ ] Write: the eye shows each part rendered, with hashtags, mentions and
      code; tapping it again returns to the text, which keeps its height.
- [ ] Write a post with a poll (and one with a poll and code). Another
      account votes once: the bars show for them and for you, not for a
      third account until it votes. After a 1h poll closes, everyone sees
      "Final results" without reloading.
- [ ] Type in Write, wait a second, and open the page icon: the draft is
      listed; opening it restores the text and code; publishing removes it.
- [ ] Schedule a post 5–10 minutes ahead: it is listed under Scheduled,
      appears on time, and leaves the list. Cancel another before its time:
      it never appears.
- [ ] A scheduled post whose code is gone by then shows "Not published"
      with the reason.
- [ ] Select lines in the reader and tap the pencil: Write opens with the
      code field; editing it shows the diff above. The published post shows
      "Suggested" and the diff; saving its code to the library saves the
      original lines.
- [ ] Paste a commit link in Write's link field: a change with several
      files lists them; choosing one shows the diff card under the text.
      The published post shows the same diff, `+n −m`, and links to the
      reader and to GitHub. A compare link (`main...feature`) works too, and
      the post keeps showing the same change after the branch moves.
- [ ] Write's change icon, Compare: a repository with two branches lists the
      changed files; `fork-owner:branch` as the head compares with a public
      fork (and a renamed fork with `fork-owner:fork-repo:branch`); the post
      links the path to the fork. Edit: a link to lines opens the editor and
      the post shows the generated diff.
- [ ] A commit in a private repository, a binary file, and a file with more
      than 300 diff lines are refused with a message.
- [ ] Add up to four images in Write (PNG, JPEG, GIF, WebP): each shows a
      preview and a spinner while uploading, and Post waits for the
      uploads. The post shows 1–4 images in a grid; a tap opens the
      full-screen view, with arrows and Escape.
- [ ] Post actions sit on one line at 390px, even with four-digit counts.
- [ ] Posts show three reactions: love, idea and bug. A post with older
      "clean" or "mind-blown" reactions still counts them in its total.
- [ ] In Write, the add-code icon opens the code field: type
      `owner/repo/`, choose a file, tap two lines and Add; Write comes back
      with the excerpt and the text kept. The same field adds a poll
      option's code and, under the change icon's Edit tab, opens the
      editor. An excerpt's "Edit" pill opens the code editor: numbered, coloured
      lines; Tab and Shift+Tab indent, Enter keeps indentation, Undo works,
      and the card above shows the diff. On an iPhone, focusing it doesn't
      zoom the page. "Discard" drops it.
- [ ] In Write, the Edit pill and × on an excerpt, and the × on a change, sit
      inside the card header and never cover its GitHub link (check at
      390px).
- [ ] An SVG or a file over 8 MB is refused with a message. A new account's
      eleventh upload in a day is refused.
- [ ] Deleting a post with images makes their URLs stop working (open one
      in a new tab before deleting). An upload never posted is gone a day
      later (Convex dashboard, Files).
- [ ] A pasted GitHub file link (with `#L10-L20`) opens the reader at
      those lines; a repository link opens its page.

- [ ] Paste a post link into a chat app or a card validator: the card shows
      the author, the text and the code (or diff). A profile and a public
      collection have cards too. A removed post's link shows the plain
      OpenHub card.
- [ ] `/rss/u/<login>`, `/rss/t/<topic>` and `/rss/r/<owner>/<repo>` open in
      a feed reader (or the W3C feed validator) with the newest posts, and
      each page's source has a `<link rel="alternate" type="application/rss+xml">`.
      An unknown login answers 404.

### Phase 4b: reach

- [ ] Swap `github.com` for OpenHub's domain in a file link with lines,
      e.g. `https://<openhub>/tokio-rs/tokio/blob/master/tokio/src/lib.rs#L10-L20`:
      the reader opens at those lines, highlighted. A folder link opens
      the folder, a repository link the repository, an issue or pull
      request link the repository. A commit or compare link opens Write
      with the change (after sign-in). `https://<openhub>/settings/keys`
      and `https://<openhub>/<owner>` alone answer 404
      (`/settings/profile` is OpenHub's own Edit profile page now).

- [ ] In the reader, select lines and tap the picture icon: the clipboard
      holds a PNG of those lines (paste into a chat). In Firefox or where
      copying images is refused, the PNG downloads instead. A post's "…" →
      Copy as image does the same for its code; with several files it asks
      which. A private repository's lines (edit the URL) answer 404.

- [ ] A post's "…" → Copy embed code; paste it into an HTML file on
      another site (or https://codepen.io): the post shows with its code,
      grows to fit, and its links open OpenHub in a new tab. Remove the
      post: within 5 minutes the embed says "This post is unavailable".
- [ ] Framing any other page (e.g. `<iframe src="https://<openhub>/">`)
      is refused by the browser.

- [ ] In Write, add an MP4 or WebM under a minute: it shows as a tile with
      its length, uploads, and plays in the post with sound and seeking
      (seeking needs Convex storage to answer range requests; note it if it
      doesn't). A clip over 60 seconds or 50 MB, a second file beside a
      video, or a .mov is refused with a message. An embed of the post
      plays the video too.

- [ ] In Write with code from a repository, press ⌘K (Ctrl+K): the
      repository's files list; type part of a name, press Enter, select
      lines in the reader and tap "Add to post": Write comes back with the
      text and both excerpts. With no code yet, the picker asks for
      `owner/repo` first, and "Add to post" still shows in the reader. A
      private repository answers "Not found on GitHub".

- [ ] In Write's change panel (Compare), type part of a repository name:
      public repositories are suggested, most starred first. Choose one
      with the arrows and Enter: the base field lists its branches (the
      default first) and tags. Type `someone:` in head: a fork's branches
      are listed. The ⌘K picker's `owner/repo` field suggests the same way.

- [ ] In Write, add a poll; on option 2 tap the add-code icon and choose
      lines in the code field (or paste a GitHub link): Write comes back with the text and options,
      and the excerpt under option 2. Publish: the post shows each option's
      code under it, voting still works by tapping the option, and the
      reader lists the post on that file. A fifth excerpt (post and options
      together), a private repository, or a commit link on an option is
      refused with a message.

- [ ] Write a three-part thread: code on the first part, a poll with code
      on one option on the second, and a change on the third (paste a
      compare link and choose a file). Add an image to another thread and
      publish it too. Each part appears like a post of its own, joined by
      the thread line, and the second part's poll can be voted on. Schedule
      the first thread (without images) a few minutes ahead: it publishes
      the same way. A part with both a poll and images, or code and a
      change, is refused.

- [ ] With `GITHUB_TOKEN_KEY` set, sign out and sign in: after GitHub, the
      browser passes through GitHub a second time without a prompt and
      lands where it started. Settings → Privacy → GitHub says Connected.
      In the Convex dashboard, `githubTokens` has one row whose ciphertext
      isn't the token. Publish a post with code: the Logs show no GitHub
      errors. Disconnect: the row goes, and GitHub → Settings →
      Applications → Authorized OAuth Apps still lists OpenHub (only the
      token was revoked). Connect again from the same tab. Revoke OpenHub on
      GitHub, then publish: it still works (server token), and the row is
      gone.

### Phase 3b: discovery

- [ ] Open a profile of someone with public GitHub repositories: up to
      three language chips show under the bio (from their own
      repositories, not forks) and link to `/lang/<language>`. A profile
      whose login has no GitHub repositories shows none, without an error.
- [ ] As A, love two posts and give a third the idea reaction. A's Likes
      tab lists the two loved posts, newest first, under "Only you can see
      your likes". B and a signed-out visitor see no Likes tab, and
      `/u/A/likes` says A keeps their likes private. A turns on Public
      likes in Edit profile and saves: B now sees the tab and the two
      posts. Remove one as a moderator: it leaves the list. After B blocks
      A, B sees "You blocked @A" on A's profile instead of any tab.
- [ ] As B, open `/t/<a topic>` and tap the eye pill: it turns accent and
      the count goes up; its recent posts appear in Following with the
      hash and the topic above them. Explore lists it under "Your topics"
      (in the rail on a laptop, in the page on a phone). A posts with that
      `#topic`: it reaches B's Following once, even if B also follows A.
      Unfollow: posts that came only through the topic leave Following.
      Do the same with a language from `/lang/<language>`.
- [ ] As B (following a repository whose owner has an OpenHub account,
      and having reacted to A's posts): the right rail shows "Who to read"
      with that owner ("Maintains owner/repo") and A ("You react to their
      posts"). × drops someone for good; Follow takes them off the list.
      Someone B blocks or mutes never appears. With an empty Following
      feed, the list shows above "Your Following feed is empty".
- [ ] Explore, search "parser", Repositories: pick Language → rust, Stars
      → 1k+, Active and Most stars; each pill turns accent, the URL holds
      them, and the results are Rust repositories with at least 1,000
      stars pushed in the last 30 days, most stars first. Typing
      `language:go` in the box with the Rust pill on still searches Rust.
      A repository with OpenHub posts shows the reply glyph and its count;
      Discussed keeps only those. × clears every filter.
- [ ] After `migrations:runAll`, open a repository with posts: files and
      folders that posts quote end with an accent dot in the tree (and in
      the folder list on a phone), stronger with more posts; hover shows
      the count. Discussion → Top lists its most-engaged posts; People
      lists who posts about it (with counts), then its followers. Post
      about a new file: its dot appears; delete the post: it goes. A
      person you blocked, or a suspended account, isn't in People.
- [ ] After `picks:refresh` (or a day's cron), Explore shows "Good first
      reads" above "New this week": five repositories with reason chips,
      and a count leading to `/explore/reads`. The language chips narrow
      the list; each repository opens in the reader. As an admin, hide one
      with the eye-off button: it leaves the list, stays out after another
      `picks:refresh`, and comes back from "Hidden". A non-admin sees no
      such buttons.
- [ ] Account menu → Edit profile (`/settings/profile`): change the bio and
      website and save; the profile shows them. Turn off Top languages:
      the chips go. The page has no pinned-post section: pin and unpin
      from a post's "…" menu, and the pinned post leads your Posts tab
      under a "Pinned" tag. On a phone, your
      profile's buttons fit on one row, and Privacy (and Moderation for
      moderators) open from the Settings section.

### Performance pass

- [ ] Open Home on a phone and scroll: code excerpts show plain text for a
      moment, then colour, in light and dark. DevTools → Network shows one
      `POST /api/highlight` per screenful and no `shiki` or `.wasm`
      download.
- [ ] Signed out, open Home, a profile, a post and `/t/<topic>` with
      JavaScript turned off: the posts are there. Turn JavaScript back on:
      no flash of grey placeholders, and the intro shows straight away.
- [ ] Signed in, reload Home: the composer shows at once (no grey block),
      and For you matches what it showed before. With your Following tab
      chosen, Home opens on Following.
- [ ] Privacy: keep your Likes private and open `/u/<you>/likes` signed
      out, and as someone you blocked: the page source holds none of the
      liked posts. Someone who blocked you: their profile's page source
      holds none of their posts. Signed in as yourself, your likes show.
- [ ] Write a post using bold, italics, `~~strike~~`, inline code, a fenced
      code block, a list, a quote, a link, a bare GitHub link, `@someone`
      and `#topic`. Preview and the posted card look the same as before:
      the GitHub link opens in the reader with a short label.

### One composer

- [ ] Home and a post's replies use the same form. Reply with code: tap the
      code icon, type `owner/repo/`, pick a file, tap two lines, Add, then
      Reply. The reply shows the excerpt and appears on your profile's
      Replies tab.
- [ ] Paste a GitHub link with `#L10-L20` into the code field: the file opens
      scrolled to those lines, already chosen. A private repository's link
      says it wasn't found.
- [ ] Edit a post within the edit window: the field looks like the
      composer's; Escape cancels, ⌘/Ctrl+Enter saves.
- [ ] "Open in Write" from the composer carries the text and code over.

### Reader: refs, ranges and comparisons

- [ ] On a phone, tap a line in the reader, then another: the range is
      selected and the address shows `#L4-L7`. Tapping the one selected
      line clears it. With a mouse, shift-click still extends.
- [ ] The path bar's branch pill lists branches and tags; choosing one
      reads the same file there. A file missing on that branch says so,
      with a link to browse the branch. Typing an unlisted commit and Enter
      reads it.
- [ ] "Compare main with another branch or fork": choose a branch, then a
      fork's `owner:branch`. Each file's diff shows; select rows (tap, tap
      on a phone) and Discuss: Write shows only those rows with their real
      line numbers. Publish: the post shows the same rows and "part of the
      change". A selection with only unchanged lines can't be posted.
- [ ] A file whose whole diff is over 300 lines can't be posted whole, but
      a section of it can.
- [ ] Several ranges: in the reader select 4–7, "Add another range", then
      15–19, and Discuss. Write shows one card with both ranges and a "Show
      N more lines" row between them; publish. The post shows the same, the
      row reveals 20 lines at a time, and the reader marks both ranges. A
      line comment on line 16 works; Copy as image draws both ranges with a
      gap row. In Write's code field, type `owner/repo/path:4-7,15-19`.

### Phase 5: reader tools

- [ ] Open a TypeScript, Python, Go or Rust file: the file bar has an
      outline icon. The panel lists its functions and types with members
      indented, filters as you type, and choosing one selects and centres
      its line. A Markdown or JSON file has no outline icon. On a phone it
      is a bottom sheet.
- [ ] The file bar's history icon lists the file's commits, newest first,
      with "Older commits" for more. A row's file icon opens the file at
      that commit; its change icon opens Write with that commit's diff of
      the file, which publishes as a diff post.
- [ ] Select some lines and tap the history icon in the toolbar: "Last
      changed in" lists the commits behind them, with their lines. The
      `lines … ×` chip goes back to the whole history. A private repository
      answers 404 from `/api/repos/<o>/<r>/blame`.

### Phase 5: your own code

- [ ] In the composer, "Add code" then "Your own": give a title, pick a
      language, write a few lines and Add. The card reads "Not from a
      repository" with the line count and language; the pencil edits it
      and the cross removes it. Publishing shows the same card on the
      post, its embed and its share image, and the post appears in no
      repository's discussion.
- [ ] In "Your own", the upload button (or dropping a file on the field)
      fills the title, language and code from a code file; an image or
      other binary file says it isn't text; a file over 200 lines shows
      the line limit and can't be added.
- [ ] With a repository excerpt attached, "Your own" isn't offered; with
      your own code attached, "Add code" is hidden.
- [ ] On Write, a thread part with your own code publishes and schedules
      like any other part.

### Phase 5: change alerts

- [ ] Save a snippet from a branch that has moved on since (or run
      `codeChecks:run` after a push to it). The next run's notification
      reads "Code you saved changed" with the path; it opens the saved and
      current lines side by side with the changed lines highlighted.
- [ ] "Save at …" updates the library card to the new commit and its
      Changed pill goes away; "Post this change" opens Write with the
      commit-to-commit diff of the file.
- [ ] A second run with no new commits sends nothing new. A snippet from a
      repository made private reports "no longer available" once.
- [ ] Settings → Alerts (also from the bell on Notifications and the
      account menu) turns code alerts off; the next change sends none.

### Phase 5: watch alerts and digest

- [ ] Follow a repository; when someone else posts about it, Notifications
      shows "1 new post about owner/repo", and a second post that day turns
      it into "2 new posts" without a second notification. The next day's
      post makes a new one. Muting the repository stops them.
- [ ] After a Monday (or `digest:sendBatch` by hand), "Your week in what
      you follow" opens `/digest/<week>`: sections for followed
      repositories, then topics and languages, three posts each, none
      repeated, nothing from muted or blocked people. "Week before" works;
      a made-up week says it isn't one.
- [ ] Settings → Alerts turns each off; signed out, `/digest/...` asks you
      to sign in.

### Phase 5: tours

- [ ] No migration: `isTour`, `tourRepo` and `staffPickAt` are optional,
      and older collections are not tours.
- [ ] New collection → tick Tour. On its page, paste a GitHub link with
      `#L10-L20` and a note: a "Step 1" card appears with the path, lines and
      the branch's current short commit. A private repository's link, a
      missing file or lines past the end are refused with a message; a file
      from a second repository is refused once the first is set.
- [ ] "Start the tour" opens step 1 in the reader frame with the lines
      selected and the note on the right (a sheet on a phone). `]` and `[`
      move between steps; the last step's Finish returns to the tour.
      Selecting lines shows the reader's toolbar above the sheet.
- [ ] Made private, the tour's steps say "isn't available" to another
      account and in a private window; held by a moderator, the same.
- [ ] As an admin, the tour's "…" menu has "Make a staff pick"; it appears
      on Explore under Tours. The repository's page lists the tour above
      Discussion.

- [ ] On a step, the strip under the bar has one segment per step; read
      steps behind are pale accent, the current one solid. Tapping a
      segment goes there. "Step 3 of 8" opens the outline (a sheet on a
      phone) with titles and paths; Escape, a tap outside and choosing a
      step close it. Leave and come back: read steps keep their checks
      (same browser only). On a phone, swiping the note sheet left goes
      to Next, right to Back; scrolling code sideways doesn't.
- [ ] Select other lines on a file step, then "Show the lines" (the target
      icon on a phone): the step's own range is selected again and
      centred, and pulses briefly. With reduced motion on, no pulse.
- [ ] As the tour's owner, drag a step by its handle with a mouse, and on a
      phone with a finger: the row follows, an accent line shows where it
      lands, and the order stays after a reload. Focus a handle and press
      the down arrow: the step moves and keeps focus. Another account sees
      no handles.
- [ ] Click a step's note: the editor opens; a link in the note still
      opens the link. A step without a note shows "Add a note".
- [ ] In "Add a step", paste a GitHub link with a branch and lines: the
      file, the branch's current commit and the lines show before Add. A
      line of text says it isn't a file link; a link from another
      repository is flagged. "Pick lines in the reader" opens the file;
      select lines, choose "Add to tour": the tour's page opens with the
      link filled in and the note focused.
- [ ] Read a tour to step 4 and go back to its page: "Continue at step 4"
      and "Start over".
- [ ] On a tour's page, each file step's chevron unfolds its lines under
      the note with real line numbers and colour; folding and unfolding
      again doesn't refetch (Network tab). A whole-file step shows 60 lines
      and "Open in the reader". At 390px long lines scroll inside the card,
      not the page. A step whose repository went private says so with "Try
      again".

### Tour library

- [ ] No migration: `area` is optional. Deploy (the new `by_tour_area`
      index builds on deploy), then sign in once on production with the
      account the tours should belong to, and run:
      `npx convex run --prod tourSeed:run '{"login":"<that GitHub login>"}'`.
      It prints `created`, `skipped` and `failed`; expect fifty created and
      nothing failed. A failure names the tour and why (a repository gone
      private, a file moved); running it again only adds what is missing.
      It takes a minute or two: it fetches about 300 files from GitHub.
- [ ] Explore opens with Tours: twelve cards in a row that scrolls
      sideways, DOOM first, and "All tours" beside the title. For you shows
      the same row after the third post; signed out, Home's introduction
      has "Take a tour". The landing page's "02 Tours" shows six cards, each
      opening the library on its area with that tour first. `/explore/tours` signed out lists fifty, twenty at a time;
      each chip shows only its area (Databases: SQLite, Redis, LevelDB,
      bbolt).
- [ ] Open a few tours and step through them: each step's lines are
      selected in the reader and the note reads against the code. Spot-check
      a long file (stb_image.h, sqlite's btree.c) and a tour on a branch
      other than main (Redis on unstable, xv6 on riscv, libuv on v1.x).
- [ ] On a phone, a step page has no floating Write button over the
      sheet's Next, and the step's lines open centred in the space above
      the sheet, not behind it.
- [ ] The landing page's top bar and footer link Tours; `/sitemap.xml`
      lists `/explore/tours`.

### GitHub owner pages (F53)

- [ ] No migration. `GITHUB_API_TOKEN` should be set on Vercel: owner
      pages never use the viewer's token, so without it they share
      GitHub's 60 anonymous calls an hour.
- [ ] Open `/repos/<an organization>`: square avatar, "Organization", its
      description, website and repository count. Repositories lists 30
      public ones by last push; "Show more" adds 30 without jumping.
- [ ] Type → Forks shows only forks; Language narrows; Order → Most stars
      reorders. "Find a repository" waits for three letters, then lists
      matches; clearing it brings the list back.
- [ ] Open `/repos/<a person>`: round avatar, followers and following. If
      they're on OpenHub, "On OpenHub" links to their profile and Follow
      works. Their private repositories never appear, even when you are
      that person and signed in.
- [ ] A repository's header: the owner's name and avatar open their page.
      An OpenHub profile's GitHub button opens it too. Explore: pasting
      `https://github.com/<owner>` opens it; searching `@<owner>` shows a
      "<owner> on GitHub" row on People. `https://<openhub>/<owner>`
      redirects to it.
- [ ] Overview: a person with a profile README (`<login>/<login>`) shows
      it, with its images; an organization's comes from
      `.github/profile/README.md`. "Pinned" lists what they pinned on
      GitHub (needs `GITHUB_API_TOKEN`); without pins it reads "Popular
      repositories". A pinned private repository never shows.
- [ ] Contributions (a person only): the calendar matches GitHub's for the
      last year, its total too; on a phone it opens at the latest week and
      scrolls sideways. The Year menu switches to a calendar year. Hovering
      a square says "4 contributions on Mar 3". "Most commits" lists public
      repositories only. An organization has no Contributions tab.
- [ ] Activity (a person only): their pushes, pull requests opened and
      merged, releases and new repositories from the last 90 days, by day,
      newest first, matching what they did on GitHub. A push opens
      the compare view with its commits' files; a pull request from a fork
      opens its change too; a release opens the code at its tag. Push to a
      private repository of yours: it never appears. An organization has
      no Activity tab, and `?tab=activity` on one shows its Overview.
- [ ] People (an organization only) lists its public members, 30 at a
      time; each opens their own page, and members on OpenHub have an "On
      OpenHub" pill. A member whose membership is private never appears.
- [ ] On OpenHub: an owner whose repositories have posts lists them with
      counts, then tours of them, then the newest posts. Block one of the
      authors: their posts leave the list. A held post never shows. An
      owner whose name starts another's (`ab` and `abc`) shows only its own.
- [ ] On a 390px phone the tabs scroll sideways, and opening
      `?tab=openhub` shows "On OpenHub" underlined in view.
- [ ] `/repos/<no-such-account>` is the not-found page.

### Landing page, mark and README

- [ ] No migration. In a private window, open `/`: the landing page, at
      the address `/`. "Look around first" leads to the feed, and `/` stays
      the feed afterwards in that browser. Signed in, `/` is the feed.
- [ ] The hero's lens sits on `i  = 0x5f3759df - ( i >> 1 );` and reads
      along it; with a mouse it follows the pointer along that line.
- [ ] Scroll through "How it works": lines light one by one, the pin snaps
      on, the post forms, replies arrive. Scroll back: it plays backwards.
- [ ] Paste `https://github.com/<owner>/<repo>/blob/<branch>/<file>#L3-L9`
      into "Try one of yours": the link it shows opens the reader there.
- [ ] Turn on Reduce motion: nothing moves, every section shows its
      finished state. Check 390px, 768px and 1440px in light and dark.
- [ ] The new icon in a browser tab, on an iPhone home screen and as an
      Android maskable icon.

### GitHub network (F55, 8.1)

- [ ] No migration: `githubImports` is a new table and
      `users.githubFindable` is optional. Deploy Convex with the code.
- [ ] Sign up with a GitHub account that follows people who are already
      members: within seconds the home feed shows "People you follow on
      GitHub are here" with them ticked. Untick one and press Follow: the
      others are followed, the card says how many and then goes.
- [ ] A member who follows the new account on GitHub gets "… joined
      OpenHub" with a Follow pill. With Settings → Alerts → "People you
      follow on GitHub join" off, they don't.
- [ ] Turn off "Findable from GitHub" in Edit profile: you leave other
      people's cards, and an earlier "joined" notification about you goes.
- [ ] An existing member sees "Find people you follow on GitHub"; Find
      reads GitHub once, and a second try the same day says to try
      tomorrow. × closes the card for good.
- [ ] Check the card at 390px, 768px and 1440px in light and dark.
- [ ] (8.2) Star a repository on GitHub that has posts here, then sign up
      (or Find): the card lists it under "Repositories you starred,
      discussed here", and Follow follows it. A new post about it sits
      higher in For you than an equally busy one about a repository you
      neither follow nor starred.

### README badge (F55, 8.3)

- [ ] Open `/badge/<owner>/<repo>` for a repository with posts: "OpenHub |
      N posts" on amber. One without posts: "discuss". A private or
      missing repository: grey "not found".
- [ ] "README badge" in a repository's header copies the Markdown; pasted
      into a GitHub README (or a gist's Markdown preview), the badge shows
      and links to the repository's page here.

### Opening a GitHub issue (F55, 8.4)

- [ ] On a post quoting lines, "…" → "Open an issue on GitHub": GitHub's
      form opens in a new tab on that repository, titled with the post's
      first line; the preview shows the quoted lines as code and the
      post's link. A suggested change appears as a code block, a diff
      post links the comparison. Posts without a repository have no item.

### Releases (F55, 8.5)

- [ ] No migration: `releases` is a new table. Deploy Convex with the code;
      the "releases of followed repositories" cron runs daily at 08:29 UTC
      (or run `releases:run` from the dashboard to fill it now).
- [ ] Follow a repository that published a release this week: the
      Following tab opens with "New releases" and it. The tag opens the
      release notes on GitHub; "Discuss" opens the comparison with the
      release before in the reader. Mute the repository: it goes.

### Importing a gist (F55, 8.6)

- [ ] No migration. In Write, choose "Your own" code, press the link
      button and paste one of your public gists: the title, language and
      code fill in. A secret gist, someone else's gist or a non-gist link
      says why it can't be imported.

### Sponsor link (F55, 8.7)

- [ ] Needs `GITHUB_API_TOKEN` on the Next.js deployment (GraphQL refuses
      anonymous calls). `/repos/<someone with a Sponsors page>` shows
      "Sponsor", which opens `github.com/sponsors/<login>`; an account
      without one shows no link.

### Tagging people (F54)

- [ ] No migration: `notifications.collectionId` is optional. Deploy
      Convex with the code.
- [ ] Reply to a thread with several people in it and type `@`: the person
      you're replying to comes first, then whoever started it, then other
      repliers ("In this conversation"), then people you follow. Type
      `@an`: the list narrows; ↓ and Enter insert `@login ` and the cursor
      follows. Escape closes the list but not the reply. A line comment
      behaves the same.
- [ ] Block someone in the thread, or have them block you: they never
      appear. A held or removed reply's author doesn't appear either.
- [ ] Write, each thread part and editing a post show the picker too.
      Tag eleven people: a note says only the first ten are notified.
- [ ] On a 390px phone the list is as wide as the field and opens above
      the line when the keyboard leaves no room below.
- [ ] A public collection's description `@<friend>`: they get "…
      mentioned you in a collection", which opens it. Editing it again
      notifies nobody new. Make it private: the notification goes. A
      private collection's dialog offers no suggestions and notifies
      nobody; making it public then notifies everyone it tags. A tour
      step's note tags the same way, and the tour's maintainers come first
      in its list.

### Phase 5: maintainer badges

- [ ] After `migrations:runAll --prod`, the `repoRoles` table fills over
      about half an hour (Convex dashboard → Data). `GITHUB_API_TOKEN` must
      be set on Convex; without it most checks fail and are retried hourly.
- [ ] Post about a repository you own: within a few seconds a blue shield
      follows your name on that post, its tooltip "Maintainer of you/repo".
      Your posts about someone else's repository show no shield.
- [ ] Post about an organization's repository where your membership is
      public (github.com/orgs/<org>/people): a blue shield, "…, as a member
      of <org>". Make the membership private: the shield goes at the
      next weekly check (`npx convex run roles:refresh --prod` once it is
      due).
- [ ] A top-30 contributor who isn't a member gets a grey shield, "Top
      contributor to owner/repo". The repository's People tab shows the
      same shields after the names.
- [ ] A private repository never gives anyone a badge.

### Phase 5: view counts

- [ ] The first deploy after F25 installs the `shardedCounter` component
      (`convex/convex.config.ts`); the Convex deploy log lists it. No
      migration: posts start at no views.
- [ ] From a second account (or signed out, with `OPENHUB_SERVER_SECRET`
      set on Vercel and Convex), scroll a post into view for a second. Within
      about 10 seconds, or on leaving the page, the author sees an eye and
      "1" at the end of its action row (after the date on a phone). Its
      tooltip ends "only you can see this". The second account sees no eye.
- [ ] Reloading in the same tab doesn't count it again; a new tab does.
      The author's own scrolling never counts.
- [ ] DevTools → Network: `POST /api/views` answers 204 with a body of
      `{"ids":[…]}` only, and nothing about views appears in the post's
      embed, share card or RSS.
- [ ] On a 360px and a 390px phone, a post with big counts never has two
      action buttons touching; on 360 the reactions may show icons only,
      and their counts come back when the phone turns sideways.

### Menus that load on first use

- [ ] Signed in, on a feed: the first tap on a post's "…", the repost
      button, the sidebar's account button and a profile's "…" opens the
      menu at once (a brief load the very first time on a slow phone).
      Escape closes it; it opens again. Edit post appears within the edit
      window on the first open.
- [ ] A post with _italic_ text shows true Newsreader italics.

### App feel

- [ ] On an iPhone, Safari's Share → Add to Home Screen: the icon is the
      ink square with chevrons. Opened from it, OpenHub has no browser bar,
      the status bar sits over the page colour (light and dark), and the
      page header sticks just below it.
- [ ] On Android Chrome, Install app: the icon is masked cleanly, and a long
      press on it offers Write, Explore and Notifications.
- [ ] Tap a tab: it lights at once and the column shows a skeleton until the
      page arrives. Tap the open tab after scrolling: it scrolls to the top.
- [ ] Tap into the search field or a reply box on an iPhone: the page does
      not zoom.

### Security pass

- [ ] `curl -sI https://<site>/` shows `strict-transport-security`,
      `x-content-type-options: nosniff`, `referrer-policy`,
      `permissions-policy`, `x-frame-options: SAMEORIGIN` and a CSP with
      `frame-ancestors 'self'`. `curl -sI https://<site>/embed/posts/<id>`
      shows `frame-ancestors *` and no `x-frame-options`.
- [ ] Signed out, open `/signin?next=/%5Cexample.com` and sign in: you land
      on OpenHub's home, not example.com. `/signin?next=/bookmarks` still
      lands on Bookmarks.
- [ ] Hold a post (or block someone), then open its reactors list from
      another account: it is empty.
- [ ] Optional, recommended before announcing: in Vercel → Firewall, add a
      rate-limit rule for `/api/`, `/embed/`, `/badge/` and
      `/posts/*/code/` (for example 120 requests a minute per IP). The
      reader's routes call GitHub with `GITHUB_API_TOKEN` for signed-out
      visitors, so a scraper could spend that token's hourly limit, and the
      others render on every request.
- [ ] Import a gist in Write: it still works, and counts against the hourly
      fetch limit (120, or 40 for an account under a week old).

### Search and link previews

- [ ] `https://<site>/opengraph-image` shows the site card: "Somebody
      should read the code." on the left, tempo's parse.ts with lines 14–18 in amber on
      the right.
- [ ] View the source of `https://<site>/` signed out: `og:image` and
      `twitter:image` point at `https://<site>/opengraph-image?…`, and
      `<link rel="canonical">` is `https://<site>`. A post's page points at
      its own `/posts/<id>/opengraph-image-…`.
- [ ] Paste the site, a post and a profile into a new X post (or a preview
      tool such as opengraph.xyz): each shows its large
      card. X keeps a card for about a week; to see a new one sooner, share
      the link with a query you haven't used before (`https://<site>/?v=3`, then `?v=4`).
- [ ] `https://<site>/robots.txt` lists the disallowed paths and a
      `Sitemap:` on the production domain; `/sitemap.xml` lists `/`,
      `/explore`, `/explore/reads` and `/explore/tours`. On a preview deployment robots.txt
      reads `Disallow: /`.
- [ ] `curl -sI https://<site>/compose` shows `x-robots-tag: noindex, nofollow`.
- [ ] Copy a post's embed code, take the `src` address
      (`https://<site>/embed/posts/<id>`) and paste it into a new X post
      with a query you haven't used (`?v=1`): X shows the post's large card.
      `https://<site>/embed/posts/<id>/image` is the same picture as the
      post's own card. Opening the embed address in a tab goes on to
      `/posts/<id>`; the iframe from the embed code still shows the framed
      post. robots.txt has a second group for Twitterbot and the other
      preview bots without `Disallow: /embed/`.
- [ ] Optional: add the site to Google Search Console and submit
      `/sitemap.xml`.

### UI pass

- [ ] Light and dark: grey metadata (times, handles, counts) is a shade
      darker in light and lighter in dark than before, and still clearly
      quieter than body text.
- [ ] With a keyboard on a post with a long code line: Tab reaches the code,
      and the arrow keys scroll it sideways. Tab skips the avatar and goes
      to the author's name.
- [ ] VoiceOver or TalkBack in Write: typing `@an` announces the suggested
      people, and ↑/↓ read the highlighted one.
- [ ] A repository's README: links are underlined.
- [ ] In a time zone other than UTC, open a post's own page and hover its
      time: the tooltip shows your local time, and the console has no
      hydration warning.
- [ ] Tab through the reader's file tree: each row shows the focus ring.
      Tab into the report dialog's note: its border turns blue.

## Known gaps

- Pages were checked with mock data in development. The flows above are the
  first run against a real backend.
- `convex/_generated/api.d.ts` was edited by hand during Phases 2–4;
  `npx convex dev` or a deploy regenerates it.
- Comparing across forks (`base...owner:repo:head`) was built from GitHub's
  documentation; the build sandbox couldn't reach GitHub's API to try it.
- The GitHub URL swap can't open an owner named like an OpenHub route
  (`u`, `t`, `posts`, `explore`, `repos`, …): OpenHub's page wins. A branch
  with a slash in a swapped link is read as its first segment.
