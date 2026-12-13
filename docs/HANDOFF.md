# Handoff

Where the work stands, for whoever picks it up next. Updated at the end of
each working session.

## Status (December 2026)

- Phases 0–3a and Phase 4a are built, tested and pushed. See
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
- Nothing has run against a real backend yet. Production Convex has not been
  deployed with Phase 4; `docs/LAUNCH.md` lists the deploy steps and hand
  checks.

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

## Next

1. Plan Phase 4b in `docs/plans/phase-4.md` (or a new `phase-4b.md`):
   the GitHub URL swap (F52, below), "Copy as image" (F31, can reuse
   `lib/og.tsx`), embeds (F32), video (F9), the ⌘K file picker (F18), a
   snippet per poll option (F16). The browser extension (F52) was dropped;
   don't build it. Phase 3b is also still to plan.

### GitHub URL swap (F52)

Change `github.com` to OpenHub's domain in any GitHub URL and land in the
reader: `https://github.com/tokio-rs/tokio/blob/master/tokio/src/lib.rs#L10-L20`
becomes `https://<openhub>/tokio-rs/tokio/blob/master/tokio/src/lib.rs#L10-L20`.

- `readerUrlForGitHub` in `lib/source.ts` already maps repository, `tree`
  and `blob` URLs to the reader (`/repos/...`). Reuse it rather than writing
  a second parser.
- The reader uses GitHub's `#L10-L20` form. The fragment never reaches the
  server, but a redirect whose `Location` has no fragment keeps the
  browser's, so a server redirect (`proxy.ts` or a root catch-all route)
  keeps the line range. Check this in a real browser.
- Top-level routes (`u`, `t`, `posts`, `explore`, `lang`, `compose`,
  `settings`, `admin`, `api`, `auth`, `rss`, `signin`, `bookmarks`,
  `notifications`, `snippets`, `repos`) win over an owner of the same name;
  list that as a known gap.
- Map `commit/<sha>`, `compare/<a>...<b>` and `pull/<n>` to Write's change
  flow (`/compose?change=...`, see `parseGitHubChangeUrl`) or to the
  repository, whichever is simpler; a bare `/<owner>` can go to GitHub's
  profile or 404.
- Unknown or private repositories show the reader's usual not-found page.
  Nothing new is fetched in the redirect itself.
- Tests for the mapping; a hand check in `docs/LAUNCH.md`.
2. Or start Phase 5 from the outline in `docs/plans/README.md`.
