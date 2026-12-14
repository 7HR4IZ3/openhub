# Handoff

Where the work stands, for whoever picks it up next. Updated at the end of
each working session.

## Status (December 2026)

- Newest: interactive tours, in three slices (the owner's request), all
  done:
  1. A tour's page unfolds each file step's lines in place, fetched once
     at the step's commit through `/api/repos/<o>/<r>/lines`.
  2. The step reader has a progress strip, an outline ("Step n of N"),
     read steps remembered per device, swipe on the phone sheet, "Show
     the lines" and a pulse of the lines on arrival.
  3. The owner drags steps (touch included) or uses the arrow keys, edits
     notes by clicking them, previews a pasted link before adding it, and
     can pick lines in the reader ("Add to tour"); readers get "Continue
     at step k".
  See ARCHITECTURE and DESIGN, "Tours", and LAUNCH, "Phase 5: tours".

- Before that: embed links unfurl on X. An embed address shared as a link
  showed as bare text: robots.txt kept every crawler out of `/embed/` and
  the page had no card tags. Now link-preview bots may read embeds, the
  page carries the post's card tags with a fixed image address, and a
  person opening it on its own goes on to the post (ARCHITECTURE,
  "Embeds"; LAUNCH, "Search and link previews").

- Before that: the tour library. Fifty tours of well-known public repositories
  (Lua, SQLite, Redis, Linux, git, React, DOOM, nanoGPT, WireGuard and
  more), ten areas of five or so each, written in `convex/tourSeedData.ts`
  and stored by running `tourSeed:run` with the owner's login once after
  deploying (LAUNCH, "Tour library"). `/explore/tours` lists every public
  tour with area chips and is open to signed-out visitors. Tours are
  advertised at the top of Explore, in the For you feed after the third
  post, in Home's signed-out introduction and in a landing-page section
  (DESIGN, "Tours"; ARCHITECTURE, "Tour library").

- Before that: search and link previews. Links to the site showed a blank card
  on X: there was no share image for the landing page and no
  `metadataBase`. Now `app/opengraph-image.tsx` draws a site card,
  `lib/site.ts` decides the public origin, and the site has robots.txt, a
  sitemap, canonical links, `noindex` for private pages and previews, and
  `WebSite` structured data (ARCHITECTURE, "Search and link previews";
  LAUNCH, "Search and link previews"). Share cards now use the current mark.
  The tagline is now "Somebody should read the code." (`SITE_TAGLINE`).

- Before that: a pre-launch security and UI pass, twice. Security pass 1 fixed
  an open redirect after sign-in (`safeNextPath`), tour steps from
  repositories that later went private, reactor lists on posts the viewer
  can't see, and added HSTS, nosniff, Referrer-Policy and Permissions-Policy
  (ARCHITECTURE, "Headers and redirects"; LAUNCH, "Security pass").
  UI pass 1 made `ink-3` meet AA contrast, named or hid avatar-only links,
  made sideways-scrolling code focusable, labelled the side columns, gave
  small targets 24px, fixed the @ picker's ARIA, and underlined README links
  (DESIGN, "Accessibility"). Security pass 2 refused dot segments in GitHub
  API paths, put gist imports under the fetch limit, and made `/api/views`
  ignore a malformed Origin. UI pass 2 made focus visible in the file tree
  and every bordered field, and moved local-time tooltips after hydration
  (`useHydrated`) so seeded pages show the reader's time, not UTC.

- Before that: F55 GitHub integrations (`docs/plans/github-integrations.md`),
  all seven slices built. 8.1 brings your GitHub network over: `convex/network.ts`,
  the home feed's card and the `joined` notification (ARCHITECTURE, "GitHub
  network"). 8.2 adds stars: a For you boost and starred repositories on
  the same card. 8.3 is the README badge (`/badge/<owner>/<repo>`). 8.4
  opens a prefilled GitHub issue from a post's menu. 8.6 imports your own
  public gists as your own code. 8.7 adds a Sponsor link on owner pages.
  8.5 shows new releases of followed repositories atop the Following feed
  (a daily cron, `convex/releases.ts`).

- Before that: the landing page (`/welcome`, shown at `/` to signed-out
  visitors until they choose to browse), a new mark and app icons, and a
  README with screenshots. The hero quotes Quake III's `Q_rsqrt` unchanged,
  comment included; every other person and project on the page and in
  `public/landing/` is fictional. DESIGN ("The mark", "Landing page") and
  ARCHITECTURE ("Landing page") describe them.

- Phases 0–3a, 4a and 4b are built, tested and pushed. See
  `docs/plans/README.md` for the phase table and `docs/ROADMAP.md` for every
  feature's state.
- Phase 4a slices, newest last: edit window (F15), hashtags and GitHub links
  (F17), Write preview (F18, part), polls (F16), drafts and scheduled posts
  (F14), suggested changes (F13), diff posts (F12), images (F9, images only),
  share cards and RSS (F52, part). The "As built" notes in
  `docs/plans/phase-4.md` record what differs from the plan.
- Changes the owner asked for during Phase 4a, all built:
  - Three reactions only: love, idea, bug (`OFFERED_REACTIONS` in
    `convex/schema.ts`). Old "clean" and "mind-blown" reactions stay stored
    and count in totals; new ones are refused.
  - Images have no captions or alt text input.
  - Diffs come from comparing commits, branches or forks, or from editing
    the quoted lines in Write (`components/posts/change-field.tsx`).
  - Post actions sit on one line: reactions, Reply, Repost on the left;
    Bookmark and Share on the right.
  - Buttons in Write's excerpt and diff cards sit inside the card header and
    never cover its GitHub link.
- Phase 4b slices, newest last: the GitHub URL swap (F52), Copy as image
  (F31), embeds (F32), video (F9), the ⌘K file picker (F18), a snippet per
  poll option (F16). The "As built" notes in `docs/plans/phase-4b.md`
  record what differs from the plan.
- After Phase 4b, on request: Compare suggests repositories, branches and
  tags as they're typed (`components/ui/suggest-input.tsx`), and every part
  of a thread takes what a single post takes (code, a change, images or a
  video, a poll with option code), like separate posts stitched together.
  People's own GitHub tokens (public data only) are used for their GitHub
  requests once `GITHUB_TOKEN_KEY` is set; see DECISIONS and LAUNCH, which
  lists the OAuth callback URL change it needs first.
- The UI audit's six look-and-feel changes are built: full-width
  attachments on phones, colour initials, code-card details in the header
  from 640px, poll option code under an accent rule, "Start here" in
  Explore's rail, and privacy tabs that fit a phone.
- Phase 3b is being built in the plan's order (3b.6, 3b.1, 3b.2, 3b.3,
  3b.5, 3b.4). The owner answered its questions: followed topics reach
  Following as well as For you; profile languages come from GitHub; Likes
  are private unless a person makes theirs public. Built so far: 3b.6 (top
  languages, Likes tab, and a full Edit profile page at
  `/settings/profile`, asked for during the slice), 3b.1 (following
  topics and languages), 3b.2 (suggested people), 3b.3 (Explore's
  repository filters and discussion counts), 3b.5 (readable picks: "Good
  first reads"), 3b.4 (the repository hub: Top and People tabs, heat dots
  in the file tree). Phase 3b is complete; 3b.4 needs its migrations run
  (LAUNCH). The "As
  built" notes in `docs/plans/phase-3b.md` record what differs.
- Performance pass (after Phase 3b, on request; the target is 80% faster):
  measured with a production build against a local Convex backend and a
  GitHub stand-in, on a throttled phone profile. See "Performance" in
  `docs/ARCHITECTURE.md` for the method and numbers. Built so far: code
  colour for excerpts comes from the server (`/api/highlight`); first pages
  of posts render on the server as the reader (`<Seeded>`, `ServerSession`);
  post text is parsed by `lib/post-text.ts` instead of react-markdown.
- Owner's UI requests (December 2026), in progress: post cards share one
  left edge (done); one composer for posts, replies and edits with a
  single code field (done: `PostComposer`, `CodeField`); the same field
  on Write, with a labelled Edit / Discard button on excerpts that opens a real code
  editor (numbers, colour, indentation) (done); the reader: tap-to-range
  on phones, a branch and tag picker, a compare view, and posting a section
  of a diff (done); several ranges of one file in one excerpt, with the
  lines between them revealed 20 at a time (done); an app-like feel:
  install, loading screens, tab and press feedback, iPhone details (done).
  More performance work (done: menus load when reached for, smaller and
  fewer preloaded fonts; see "Performance" in ARCHITECTURE, measured
  without a backend). F36 is done: topic and language pages have Top,
  Repositories and People tabs from an hourly ranking (`tagRanks`). The Phase 5 plan is
  `docs/plans/phase-5.md`; its first slice, 5.0, repairs what the
  performance work cost (menu load failures, first-tap waits, non-Latin
  fonts, uncoloured code on a failed request, tables in posts).
- Phase 5, in progress (owner's picks: F43, F44, F30, F29, F50, F25, F38,
  F47; 5.0, F42, F7 and F48 wait). Done: F43 outline, F44 history and blame,
  F30 original snippets (with file upload), F29 change alerts,
  F50 watch alerts and digest, F25 view counts (with a phone fix for the
  action row: tighter buttons, and reaction counts fold to icons when a
  row still can't fit), README tables that stay readable on phones,
  F38 tours and F47 maintainer badges. The owner's picks are all done.
- F53 GitHub owner pages (`docs/plans/github-owners.md`) are done on the
  owner's request with the plan's recommended answers: `/repos/<owner>`
  with Overview, Repositories, Contributions and Activity (people), People
  (organizations) and On OpenHub.
- F54 tagging people (`docs/plans/tagging.md`) is done with the
  recommended answers: an `@` picker in every post field and in public
  collections and tours, with the conversation's people first. Public
  collections now notify the people they tag. 7.3 (topic suggestions),
  5.0, F42, F7 and F48 are still waiting.
- Nothing has run against a real backend yet. Production Convex has not been
  deployed with Phase 4; `docs/LAUNCH.md` lists the deploy steps and hand
  checks ("Phase 4b: reach" for the newest).
- Not checked against live GitHub (the sandbox's API calls are refused):
  the code-image routes, the file picker's listing, and Compose's option
  links. They were checked against a local fixture (`GITHUB_API_URL`).

## UI rules from the owner

- Outline icons only.
- Text only where it's truly needed; icons otherwise.
- Reactions are listed in the post's action row, not hidden in a picker.

## Working rules

- Read `AGENTS.md`, `docs/ARCHITECTURE.md` and `docs/DESIGN.md` first.
- Only public repositories. Excerpts and diffs are fetched by the server at
  a full SHA, never accepted from the client. No GitHub calls from the
  browser.
- Don't open pull requests. Don't run production Convex migrations; the
  owner runs them by hand.
- No Convex deployment is available while building, so
  `convex/_generated/api.d.ts` is edited by hand when a module is added.
- Before every commit: `npm run typecheck`, `npm run lint`, `npm test`, and
  `NEXT_PUBLIC_CONVEX_URL=https://ci-placeholder.convex.cloud npm run build`.
  Format only touched files with `npx prettier --print-width 120 --write`.
- Check UI at 390, 768 and 1440px in light and dark. A temporary
  `app/zz-preview` page with a fake `ConvexProvider` works well for this;
  delete it before committing.
- Each slice: tests, visual check, docs (ROADMAP, DESIGN, ARCHITECTURE,
  LAUNCH hand checks, the plan's "As built" note), all checks, one commit,
  pushed.
- Push to `main` only (`git push origin HEAD:main`). Don't push to the
  session's `claude/...` working branch.

## Next

The owner deploys and runs the hand checks in `docs/LAUNCH.md` ("Phase 4b:
reach" and "Phase 3b: discovery"). Continue Phase 3b with the next slice
not marked "As built" in `docs/plans/phase-3b.md`.
