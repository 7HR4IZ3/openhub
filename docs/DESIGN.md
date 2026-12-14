# Design

OpenHub should read like a good publication and browse like a good code
editor. The feed is for reading and talking, so it is editorial. The reader is
for concentrating, so it is quiet and dense.

## Principles

- **Words and code first.** No decorative panels, gradients or illustrations.
  Hierarchy comes from type, spacing and thin rules. The exceptions are the
  profile banner, a blurred wash of the person's own avatar, and the
  landing page (below), which is allowed motion and a few soft washes.
- **One accent.** Ink blue is used for links and focus only. Each reaction
  has its own colour (below), seen only on the reaction it marks. Selected
  code lines use a soft amber highlight with a left edge.
- **Icons before words.** An action that an icon names clearly has no text
  label: the icon carries an `aria-label` and a `title`, and a count when
  there is one. Text stays where an icon would be ambiguous: tab names,
  "Follow" on a person, empty states, errors and confirmations.
- **Outline icons only.** Icons are outlined in every state. Active is shown
  with colour and a heavier stroke (2.25 instead of 1.75), never a fill. The
  GitHub mark and the OpenHub wordmark are logos, not icons, and stay solid.
- **Lists load more with a chevron.** Paginated lists end in an accent
  chevron (`components/ui/show-more.tsx`), not a "Show more" label. Inline
  editors cancel with an × and save with a solid check. Feed sections open
  with an accent glyph and a short serif title
  (`components/ui/section-title.tsx`).
- **Honest states.** Loading shows skeletons. Empty states say what to do next.
  Errors say what happened ("GitHub's rate limit was reached").
- **Everything pinned shows where it came from.** Every excerpt shows its
  repository, path, line range, commit and license, and links back to both the
  reader and GitHub.

## Tokens (`app/globals.css`)

| Token                     | Light                                                                | Dark                                         | Use                                                      |
| ------------------------- | -------------------------------------------------------------------- | -------------------------------------------- | -------------------------------------------------------- |
| `bg`                      | `#faf9f6`                                                            | `#151412`                                    | Page (warm paper)                                        |
| `surface`                 | `#ffffff`                                                            | `#1b1a18`                                    | Cards, inputs, menus                                     |
| `sunken`                  | `#f3f1ec`                                                            | `#100f0e`                                    | Hover, inline code, skeletons                            |
| `ink` / `ink-2` / `ink-3` | `#1f1e1c` / `#57534e` / `#716c64`                                    | `#ecebe6` / `#b6b1a8` / `#938e86`            | Text levels                                              |
| `line` / `line-strong`    | `#e8e5df` / `#d6d2ca`                                                | `#2a2825` / `#3a3733`                        | Rules and borders                                        |
| `accent`                  | `#1f4fd1`                                                            | `#8aa7ff`                                    | Links, focus                                             |
| `like`                    | `#d0335e`                                                            | `#f0608a`                                    | Like reaction                                            |
| `til`                     | `#b7791f`                                                            | `#f2b84b`                                    | TIL reaction                                             |
| `bug`                     | `#2f855a`                                                            | `#5fcf8f`                                    | Bug? reaction                                            |
| `clean`                   | `#0e7c86`                                                            | `#4fd1db`                                    | Older "clean" reactions, in the list of who reacted      |
| `wow`                     | `#7c3aed`                                                            | `#b794f6`                                    | Older "mind-blown" reactions, in the list of who reacted |
| `mark`                    | `#fff3c9`                                                            | `#3a3218`                                    | Selected lines                                           |
| `added` / `removed`       | `#e3f4e8` / `#fbe9e7`                                                | `#15301f` / `#3a1c19`                        | Diff lines in a suggestion or a diff post                |
| `avatar-1`…`avatar-6`     | soft blue, rose, amber, green, teal, violet, each with a deep `-ink` | the same hues, deep, each with a pale `-ink` | Avatars without a photo                                  |

The theme follows the system setting (`prefers-color-scheme`).

`ink-3` meets WCAG AA (4.5:1) for small text on `bg`, `surface` and
`sunken` in both themes: it was `#8a857d` / `#847f78` (3.5:1 and 4.4:1)
until the launch pass. Keep any new text colour at 4.5:1 on the surfaces it
sits on; check with axe (`color-contrast`).

## Accessibility

- Every link and button has a name. An avatar link that repeats the name
  link beside it is `aria-hidden` and `tabIndex={-1}`; an avatar that is the
  only link to a person carries `aria-label="@login"`.
- Targets are at least 24×24px (WCAG 2.5.8). Small inline targets, such as
  a post's time, get padding with a matching negative margin so the text
  doesn't move.
- Code that scrolls sideways (excerpts, suggestions, diffs, the reader) is
  focusable (`tabIndex={0}`), so a keyboard can scroll it.
- The two side columns are labelled landmarks: "Navigation" and "Discover".
- README links are underlined, not only coloured (`.prose-doc a`).
- Focus is always visible: the global `:focus-visible` ring, inset by 2px
  in the file tree; bordered text fields turn their border `accent` on focus
  (never only `line-strong`).
- On the landing page, `--amber-deep` is `#94620a` in light (4.5:1 for the
  section numbers) and stays `#c98a12` in dark. Inactive steps in "Select,
  pin, discuss" dim to 50%, not 32%.

## Type

- **Geist Sans** for interface text: navigation, names, metadata, buttons.
- **Newsreader** (serif) for writing: post bodies (18px), comments, page
  titles, README headings.
- **Geist Mono** for code, paths, SHAs and line labels.

## Layout

- **Desktop (≥1280px):** labelled left navigation (260px), a 620px reading
  column, and a 350px right rail with search and new repositories.
- **Tablet (768–1279px):** icon-only navigation (76px). The right rail appears from 1024px.
- **Phone (<768px):** no global top bar. Each page has one compact sticky
  header (`components/shell/page-header.tsx`): the avatar or a back button, the
  title, and optional actions. A bottom tab bar of icons, without labels,
  holds Home, Explore, Notifications and your profile (or Home, Explore and
  Sign in); the open one is accent with a heavier stroke. Bookmarks
  are in the side navigation, and on phones a button on your own profile. Signed-in users get a floating Write button on Home,
  Explore and profiles, but not on a tour's step pages, where the note sheet's Back and Next sit. The page header and the tab bar slide away while
  scrolling down and come back on any scroll up
  (`components/shell/use-scroll-hidden.ts`). The tab bar is hidden on Write
  and Sign in. The viewport uses `viewport-fit=cover`, and the bars pad
  themselves with `env(safe-area-inset-bottom)`.
- **App feel.** A tapped tab lights at once (`useLinkStatus`) and its icon
  presses in to 90%; tapping the open tab again scrolls smoothly to the
  top. Buttons press to 97%; a post card darkens to `surface/80` while
  pressed (not when the press is on a link or button inside it). Every
  main route has a loading screen in the page's own shape
  (`components/ui/page-skeletons.tsx`: feed, post, profile, list, form),
  so the column changes the moment a link is tapped while the shell stays.
  Installed from the browser OpenHub opens in its own window
  (`app/manifest.ts`, icons in `public/icons/` and `app/apple-icon.png`:
  the mark, full bleed for the maskable and Apple icons). On iPhone the page runs
  under a translucent status bar: the body pads by
  `env(safe-area-inset-top)`, a fixed strip in `bg` covers the status bar,
  and sticky bars stick below it. Taps have no grey flash and no
  double-tap delay (`touch-action: manipulation`); on iPhone and iPad
  fields stay at 16px (and the code editor at its phone size) so focusing
  one never zooms the page.
- **Reader:** wide shell without the right rail, and the left navigation
  stays icon-only to leave room for code. The repository header and a file
  tree stay on screen while you browse; only the content pane changes, with a
  content-only skeleton while it loads. From 1024px the tree is a sticky 280px
  sidebar; below that, a **Files** button in the path bar opens it as a drawer.
  In the tree, the chevron expands a folder in place and the name opens it.
  The path bar ends with the ref picker (`components/reader/ref-picker.tsx`):
  a 32px outline pill with a branch icon, the branch or tag (or a short SHA)
  in Geist Mono, `@ abc1234` from 768px, and a chevron. It opens a 320px
  panel (the path bar's width less 8px each side on phones) with a "Find a
  branch or tag" field, the matches (the current one checked, "default" and
  "tag" in ink-3; arrows and Enter work, and Enter on a name that isn't
  listed reads it anyway), and a footer row, "Compare main with another
  branch or fork", that opens the compare view. A file that isn't on the
  chosen ref says so ("index.ts isn't on canary") with a link to browse it.
  Selecting lines: with a mouse, click a number and shift-click another; on
  a phone, tap any line, then another, for a range (a dark pill above the
  toolbar says so after the first tap); tapping the one selected line
  clears it. The file's header says the same in brief. The toolbar's
  "Add another range" (an outline list-plus icon) keeps the selection and
  starts a new one; the toolbar then reads `lines 4–7, 15–19`, the address
  `#L4-L7,L15-L19`, and Suggest, Save and Copy image hide (they take one
  range).
- **Excerpts of several ranges** (`components/posts/range-snippet.tsx`):
  each range shows with its real line numbers in one shared gutter;
  between two ranges a 32px dashed row on `sunken` reads "Show 20 more
  lines" (fewer when fewer are hidden) with an unfold icon, and "28 lines
  hidden" in Geist Mono on the right. Revealed lines join the code at 75%
  opacity. The card's details read `lines 4–7, 15–19`. In the code field,
  a tap starts a range, a second tap ends it, a tap inside a range drops
  it; the field's hint says so.
- **Compare view** (`/repos/o/r/compare/base...head`,
  `components/reader/compare-view.tsx`): the path bar reads `repo /
compare`; below it the two ends as suggesting fields (base … head, with
  `fork-owner:branch` for a fork; stacked on phones) and Compare; then a
  line of `base @ sha…head @ sha · 3 files · +5 −3`, and each file as a diff
  card, with a speech-bubble button in its header to post about the whole
  file (hidden when its diff is over 300 lines). Files GitHub shows no diff
  for are a dimmed row. Rows select like the reader's lines (the numbers
  with a mouse, the whole row by touch) in `mark` with the accent edge, and
  the floating toolbar shows the file, the section's `+n −m`, Discuss (or
  why not: "Include an added or removed line", "300 lines at most"),
  GitHub and ×. A post made from a section shows only those rows, with
  their real numbers, and "part of the change" in its card's details.
  The open file or folder is highlighted and scrolled into view, and a small
  dot shows a link that is still loading. The path bar is the sticky header.
  It shows the ref and short commit on the right. On phones it starts with an
  up-one-folder button, or back at the repository root, and long paths scroll
  sideways. On folder pages, Discussion is a column on the right from 1280px
  and follows the README below that. README tables keep their columns
  readable on phones: words wrap only at spaces, inline code keeps
  `--dry-run` whole and breaks only between its words, headers follow the
  column's alignment (start by default), and a table still too wide scrolls
  sideways inside itself. Above the code, a file bar shows lines,
  size and language, then icon buttons: Outline (for languages that have
  one), History, Raw and Wrap.
- **History** (F44, `components/reader/history-panel.tsx`): the history
  icon in the file bar opens the file's commits in the same panel shape as
  the outline (420px from md up, a bottom sheet on phones), 30 at a time
  with an accent "Older commits" row. A row: a 32px avatar, the commit's
  headline (two lines at most), then `@login`, age and the short SHA in
  ink-3, and two outline icon buttons: the file at that commit, and a diff
  post of the commit's change to the file. The selection toolbar's history
  icon (single ranges) opens the same panel as blame: a mono `lines 12–14 ×`
  chip in the header (clearing it shows the whole history), "Last changed
  in", and the commits behind the selection, newest first, each with the
  lines it wrote in mono.
- **Outline** (F43, `components/reader/outline-panel.tsx`): the outline
  icon (an indented list) opens a side panel from md up (360px) and a
  bottom sheet on phones, like the discussions panel: "Outline" and the
  count, a filter field, then one mono row per symbol with a short kind tag
  (`fn` in accent; `class`, `iface`, `type`, `enum`, `struct`, `trait` in
  the TIL amber; `impl` and `mod` in ink-3), the name, and the line number
  on the right. Members are indented 16px per level (not while filtering).
  The symbol the selection falls under is tinted accent-soft. Choosing one
  closes the panel, selects its line and scrolls it to the middle.

## The mark

A page of code whose highlighted line becomes a speech bubble: select
lines, then talk about them. `app/icon.svg` is the master: an ink square
(15/64 corner radius), two paper bars for the lines around it, and an amber
bubble (`#f2c14e`, edge `#c98a12`) with an ink bar inside and a tail at the
bottom left. `LogoMark` (`components/ui/wordmark.tsx`) draws it in
`currentColor`, so it is ink on paper and paper at night; the bubble stays
amber in both. The wordmark is the mark plus "OpenHub" in Newsreader
semibold. The PNG icons are rendered from the SVG; the maskable and Apple
ones put the mark at 78% on a full-bleed ink square.

## Landing page

`/welcome`, which signed-out visitors also see at `/`. It is the one page
built to persuade rather than to read, so it may move. It still uses only
the tokens and the three typefaces, plus the mark's amber.

- **Hero.** A wall of real code with a lens on its most famous line: the
  fast inverse square root from Quake III Arena (GPL-2.0, quoted unchanged
  and credited under the wall). The lens magnifies and colours line 561,
  reads along it while idle, and follows the pointer along that line only.
  Three margin notes from fictional readers are pinned beside it.
- **How it works.** A sticky stage scrubbed by scroll: lines are
  highlighted one by one, the rest collapses and a commit pin snaps on,
  the post forms round the excerpt, reactions count up and replies arrive.
  Without JavaScript or with reduced motion it is the finished post beside
  the four steps.
- **Reader.** The reader screenshot tilts towards the pointer with a faint
  sheen; a phone screenshot floats in front.
- **Link swap.** The sample link's host scrambles into this site's host and
  back; a field shows where any pasted GitHub link would land. On a phone
  the host sits on its own line.
- **Mentions.** A live picker (HTML, not a picture) types `@` and opens its
  groups; rings of avatars turn round an `@`, inside out in the order the
  picker offers people.
- **Feed.** Columns of screenshots drift on a tilted plane.
- **Owner pages.** A contributions calendar with OPENHUB (READ on a phone)
  in its cells, lit amber as a wave passes and around the pointer.
- **Finale.** The wordmark in outline, filled where the pointer is.

Screenshots in `public/landing/` use fictional people and projects only
(Ana Lima, Kenji Sato, Maya Rivera, Theo Okafor; `ana/tempo`), in light and
dark. `<picture>` sources pick one by colour scheme, so a visitor
downloads one set. `prefers-reduced-motion` stills every animation and
leaves each section in its finished state.

## Code blocks

Line numbers are a CSS counter rendered in a sticky `::before` gutter, so they
stay pinned while long lines scroll sideways. Clicking inside the gutter
selects; clicking code does not, so code stays copyable. With wrap on, the
number hangs in a fixed left padding. On phones, code is 12px on a 19px line.

## Components

Buttons have 6–8px corners and no shadows. Pills (Write, search, profile
actions, the GitHub link in the repository header) are fully rounded. Cards
use 12px corners and a 1px `line` border. Menus, the floating Write button and
the selection toolbar are the only elements with a soft shadow. Interface
icons are Radix Icons. The navigation uses its own 24px glyphs
(`components/ui/nav-icons.tsx`): outlined, with a 2.4 stroke and the
accent when active (the side navigation's label also turns semibold). Post actions,
reactions and follow states use the outline set in
`components/ui/action-icons.tsx` (24px grid, 1.75 stroke, drawn at 18px). Touch targets
are at least 36px, and 44px in the mobile navigation. Route-level
`loading.tsx` skeletons mirror the real layout (the reader and Explore).

### Social components

- **Post cards** (`components/posts/post-card.tsx`): in feeds, the avatar
  column, then everything else in one column: the name line, text, code,
  diffs, images, polls, quoted posts and the action row share one left
  edge. On a post's own page the author sits on top (44px avatar, name over
  handle and time, "…" on the right), and the text, attachments and
  actions below run the full width on the avatar's left edge, as on
  Twitter.
- **Avatars** (`components/ui/avatar.tsx`): a person without a photo gets
  their initial, in one of six hue pairs (`avatar-1`…`avatar-6`) chosen
  from their login, so the same person always has the same colour.
- **Code and diff cards** (`components/posts/source-card.tsx`,
  `diff-card.tsx`): the lines, ref and commit, and licence sit in the
  header in small mono `ink-3` from 640px, before the buttons, and in a
  footer row on phones (`CardMeta`).
- **Your own code** (F30, `components/posts/original-card.tsx`,
  `original-field.tsx`): code that isn't from a repository has the same
  card shape, with a code icon, the title (or "Untitled") and a bordered
  pill reading "Not from a repository"; lines and language are the meta.
  There is no commit, licence or reader link. Adding code in the composer
  or Write offers two tabs, "Repository" and "Your own"; the second has a
  title field, a language select, an outline upload button (the same as
  dropping a file on the field: its name becomes the title if none is typed,
  its extension picks the language) and the code editor, and is offered only
  while the post quotes nothing from a repository. The card's pencil edits
  it in place; the cross removes it.

- **Post actions** (`components/posts/post-card.tsx`): one row of outline
  icons: the three reactions, Reply and Repost on the left, Bookmark and
  Share on the right. Counts sit beside icons only when above zero. Each
  button is 36px tall with 8px either side of its icon (`ACTION_BUTTON` in
  `components/posts/reactions.tsx`), and the row is pulled out by 8px, so
  the first icon starts exactly on the text's left edge and the last ends
  on its right edge. Below 640px the padding is 4px (and 2px between icon
  and count), with the row pulled out by 4px, so a 390px feed card fits
  "1.2K 321 12 456 789". When even that doesn't fit (four-character
  counts everywhere, or a 360px phone), the row measures itself
  (`useCountsFit`) and the three reactions drop their counts to icons
  only, before anything can overlap; each count stays in its label and
  tooltip, and comes back once there is room. The author of a post also
  sees how many times it was seen (F25): an outline eye and the count
  ("12.9K"), at the start of the right-hand group from 640px up, and on
  phones after the date in the name line ("· 👁 12.9K" in ink-3), where the
  action row has no room. Its label ends "only you can see this"; nobody
  else gets it, and it never appears in embeds, share cards or feeds. Share opens the system share sheet on touch devices
  and copies the link elsewhere (the icon turns into a check). On a post's
  own page the row sits under a hairline; who reacted and the quotes open
  from the "…" menu ("See reactions", "See quotes"), which signed-out
  readers get too, with only those and the copy items.
- **Composer** (`components/posts/post-composer.tsx`): one form for new
  posts on Home and for replies under a post, as on Twitter: the avatar,
  "Replying to @login" for replies, a borderless Newsreader field, then a
  hairline and a toolbar of outline icons (add code, images or a video, a
  poll, a question, and "Open in Write" for threads, changes and
  scheduling), with the count and Post or Reply on the right. Replies drop
  the poll and question. A reply can carry code, so it reads as a post in
  its own right. Editing a post (`edit-post.tsx`) uses the same field and
  hairline, with × and a check.
- **Code field** (`components/posts/code-field.tsx`): one input for
  repository, file and lines (`owner/repo/path/to/file.ts:10-24`, or a
  pasted GitHub link). It suggests repositories, then files; once the path
  names a file, the file shows below in a 288px scroll box. Tap a line to
  start the range and another to end it (shift-click extends); the field's
  text follows. Add takes the range; Enter adds and Escape closes.
- **Post text** (`components/posts/post-body.tsx`): `@login` links to the
  profile and `#topic` to `/t/<topic>` (not in code, not `#123`; the rule
  is `findHashtags` in `lib/source.ts`). A link to a GitHub repository,
  folder or file opens in the reader, keeping the line range; a bare one
  shows as `owner/repo/…/file#L1-L9` in Geist Mono. Other links open in a
  new tab. Tables and task-list boxes show as the text that was typed.
- **Images** (`components/posts/post-images.tsx`): one image is shown
  whole (up to 520px tall); two sit side by side, three as one tall and two
  stacked, four in a 2×2 grid, all in one rounded frame with hairline gaps.
  No captions or badges. A tap opens a native `<dialog>` lightbox: the
  image on a near-black backdrop, round translucent × and arrows, arrow
  keys and Escape. In Write the outlined picture icon sits after the code
  icon; each image is a 4:3 preview with a round × and a spinner while it
  uploads. A part with images has no poll, and scheduling is hidden while
  any part has images. The same picture button takes one MP4 or WebM of up
  to a minute instead: in Write it is a tile like an image's, with its
  length in a small dark mono pill at the bottom left; in a post it plays
  in place in a 16:9 black frame (up to 520px tall) with the browser's
  controls, in the same rounded border.
- **Diff posts** (`components/posts/diff-card.tsx`): a card like a source
  card. The header has a file icon, `owner/repo` (to the repository) and the
  path (to the reader at the new commit; on phones only the file name),
  `+n` in green and `−m` in red, and an outlined external-link icon to the
  commit or comparison on GitHub. The body is a unified diff in Geist Mono:
  old and new line numbers, then a + or −, with added lines on `added`,
  removed on `removed` and each `@@` hunk header in a sunken band. Long
  diffs collapse behind the chevron. The commits in mono (`@ abc1234`, or
  `abc1234…def5678` for a comparison) and the licence sit in the header from
  640px, and in a footer on phones. In
  Write the change icon (two branches joined by arrows) opens a panel with
  two tabs, Compare and Edit. Compare takes a repository and a base and a
  head, each a branch, tag or commit, the head optionally in a fork
  (`fork-owner:branch`); the files that changed are listed next. Each field
  suggests as you type (`components/ui/suggest-input.tsx`): repositories
  (those the post quotes first, tagged "in this post"; then GitHub's most
  starred, with stars and description), then the repository's branches and
  tags (the default branch first and tagged "default", tags tagged "tag"),
  or a fork's after `owner:`. The list drops under the field in a bordered
  surface; arrows move, Enter or a click chooses and moves to the next
  field, Escape closes it. On phones base and head stack. The file picker's
  `owner/repo` field suggests repositories the same way. Edit is
  the code field (repository, file and lines, or a GitHub link; see
  "Code field") with an Edit button, and opens the lines in the suggestion editor, so the
  diff is generated from what you type. A diff from a fork shows
  `base…fork-owner:head` in its footer and links the path to the fork. In
  Write the card sits under its part's text with × in its header to remove
  it; that part's add-code icon is hidden while it is attached. Any part of
  a thread can carry its own change. A change
  with several files first shows a list of them with `+n −m`; files GitHub
  shows no diff for are dimmed.
- **Suggested changes** (`components/posts/suggestion-diff.tsx`): a source
  card with a proposal has a small outlined "Suggested" pill in its header
  (the one word that says the code is the author's, not the repository's)
  and shows a plain-text line diff instead of highlighted code: removed
  lines on `removed` with their original numbers and a red −, added lines
  on `added` with a green +. In Write, each excerpt has a labelled
  "Edit" pill (outline pencil and the word, since a bare pencil didn't say
  what it does) beside its × in the card header; it opens a code editor under
  the card (`components/posts/code-editor.tsx`): a bordered panel whose
  header reads "Your version of index.ts · L12–18" with a reset arrow, over
  a line-number column (numbered from the excerpt's first line, the caret's
  number in ink) and the lines in Geist Mono with syntax colour, the
  caret's line faintly tinted. Tab and Shift+Tab indent and outdent (in the
  file's own unit), Enter keeps indentation, Escape lets Tab leave. It is
  16px on phones (smaller makes iOS zoom) and 13px from 640px. The card
  above shows the diff as you type. While
  editing, the pill turns accent and reads "Discard" (an outline reset
  arrow), and on phones the card's "Suggested" pill is hidden so the file
  name keeps its room. The reader's selection toolbar has the
  same pencil, which opens Write with the field open.
- **Drafts and scheduling:** Write's header has a page icon that opens
  `/compose/drafts`. Its bottom row has a clock (not when replying): it adds
  a bordered row with the native date-and-time field, an hour ahead on a
  five-minute mark, and the button becomes "Schedule". The drafts page
  (`components/posts/drafts-view.tsx`) has a Scheduled section (clock),
  each row its date and time, the text's first lines in the serif, and an ×
  to cancel; a failed one says why in danger red and its × dismisses it.
  Then Drafts (page icon): each row opens the draft in Write; × deletes it.
- **Polls** (`components/posts/poll.tsx`): every part of a new post or
  thread (not a reply) without images has a poll toggle (three bars); on
  the first part it sits beside the question toggle and the two turn each
  other off. It adds
  a bordered box of 2–4 option fields (× beside each beyond two, + to add)
  and a row of length chips (1h 1d 3d 7d, the chosen one accent). In a post,
  before you vote, each option is a full-width outline pill in accent.
  After voting, once closed, or on your own poll, each option is a 36px row
  with a bar behind it (accent for the leader, which is also semibold; the
  line colour for the rest), your choice checked, and the percentage on the
  right. Under it: the vote count and the time left, or "Final results".
  An option can quote code: in Write each option field has the add-code
  icon (hidden once the post holds four excerpts), which opens a link field
  under it; the excerpt then shows under the option as a source card
  collapsed after 6 lines, with × to drop it. In a post the same card sits
  under the option's pill or result row; voting stays a tap on the row. The
  option's card hangs 16px in from the option, behind a 2px accent rule, so
  it reads as that option's and not the post's.
- **Editing** (`components/posts/edit-post.tsx`): your own post's "…" menu
  has Edit post for 10 minutes. It swaps the text for a bordered textarea in
  the post's serif, with the characters left, × and a solid ✓ below on the
  right; Escape cancels and ⌘/Ctrl+Enter saves. An edited post shows a
  small clock-with-back-arrow after its time (its title gives the edit
  time). On the post's page it is a button that lists the earlier versions
  under the text, newest first, in ink-2 behind a 2px rule.
- **Repost** (`RepostButton` in `post-card.tsx`): the two-arrow icon with
  its count. Reposted, it turns accent with the heavier stroke, like a
  saved bookmark. Tapping it opens a two-item menu, the only text in the
  row: Repost (or Undo repost) and Quote, which opens Write with the post
  attached. Signed out, it goes to sign in.
- **Quoted post** (`components/posts/quoted-post.tsx`): a quote post shows
  the original under its own text as a compact 12px-corner card: a 20px
  avatar, name, @login and time, up to four lines of text, and the first
  excerpt's repository and file over its first six lines of code, fading
  out when there are more. The whole card opens the original. A quoted
  post that is gone or hidden is a sunken pill: "This post is
  unavailable." Write shows the same card under the text box.
- **Several excerpts** (`SourceTabs` in `components/posts/source-card.tsx`):
  a feed card with two to four excerpts shows a strip of file tabs above one
  source card: each tab is the file name and line range in Geist Mono, the
  active one an outlined pill, and the strip scrolls sideways on phones. The
  post page stacks every excerpt. A quoted post shows its first excerpt and
  a "+N" pill.
- **Write** (`components/posts/write-form.tsx`): a post, or a thread of up
  to ten. Each part is a post of its own, stitched to the one before: it
  can carry code, a change, images or a video, or a poll, with the same
  rules as a single post. Each part has its excerpts first, each with its own buttons
  (suggest, remove) at the end of the card header after a hairline divider
  (`CardActions` in `source-card.tsx`), never floating over the card's
  links, then its text and its change or images, then its poll, then a row
  with the add-code icon (code brackets with a plus), which opens the code field (as
  in the composer: repository, file and lines with suggestions, then the
  file to tap lines in), the change, picture and poll icons, and the
  characters left. Parts after the first have an × beside their
  text. With your avatar column (from 640px), a 2px thread line joins the
  parts; on phones a hairline separates them. The bottom row has a + that
  adds a part (not when replying), an eye that previews every part as it
  will be published (text rendered, then its code as in the feed, then the
  quoted post; the eye turns accent, and tapping it again returns to the
  text boxes), and the button, "Post all" for a thread. While a post with code is being
  written, the reader's selection toolbar adds an outline "Add to post"
  button (a plus; the label hides on phones) beside Discuss, which brings
  the selection back to Write's last part. The text is kept in the tab
  meanwhile.
- **File picker** (`components/posts/file-picker.tsx`): ⌘K (Ctrl+K) in
  Write, or the find icon (a page with a magnifier) after the add-code icon
  on the last part, opens a native dialog 12vh from the top, up to 560px
  wide: chips of the repositories the post quotes (when it quotes several,
  the chosen one accent), or an `owner/repo` field when it quotes none,
  then a borderless search field with a magnifier and ×, then up to 50
  files in Geist Mono: a file icon, the name in ink and its folder in ink-3,
  both truncating. Arrow keys move the sunken highlight; Enter or a click
  opens the file in the reader at the same commit. Loading shows four
  pulsing bars; "No files match." when nothing does.
- **Line comments** (`components/posts/line-comments.tsx`): on a post's
  own page, its code's line numbers are clickable like the reader's (click,
  shift-click to extend). A selection shows a small pill under the code:
  the range in mono, a solid Reply button, copy link and ×. Reply puts a
  chip with the range (and an ×) above the reply box's text. Ranges with
  comments have accent line numbers with a 2px accent rule, and a row of
  chips under the code: the range, the reply icon and the count; the open
  one is accent. A chip opens a bordered panel of those comments (name,
  @login, the text) with Reply and ×. `#c-<source>-<start>-<end>` opens it
  from a link. A line comment shows the lines it is about above its text,
  up to four, in a small bordered block that links to them on the post.
- **Questions:** Write's first part has an outline "?" toggle beside the
  add-code icon; on, it turns accent with the heavier stroke and the
  placeholder asks "What do you want to know?". A question shows a small
  "?" after its time, which becomes an accent check once answered. The
  asker sees Accept answer (or Undo accept) in each direct reply's "…"
  menu. The accepted answer is pinned above the other replies on a faint
  accent wash, under an accent "Accepted answer" line with the check. A
  repository's Discussion has Posts, Top, Questions and People tabs. Top
  is its best-engaged posts; People lists "Posting about <repo>" (reply
  glyph, each person's post count) then "Following <repo>" (eye glyph),
  as people rows with Follow pills.
- **Heat dots** (`HeatDot` in `components/reader/repo-tree.tsx`): a
  discussed file or folder ends its row in the file tree and in the
  folder list with a 6px accent dot, at 45%, 70% or full opacity for
  1–2, 3–9 and 10+ posts; hovering shows the count. Folders count the
  posts about the files under them.
- **Threads in feeds and on the post page:** a feed card of a thread's
  first post has an accent "Show this thread" link with the thread icon
  under its content. The first post's page shows the continuations right
  after it, joined by the thread line, then the reply box and other
  replies.
- **Reactions** (`components/posts/reactions.tsx`): three, always
  visible, with no picker: heart (love), bulb (idea), bug. Older "clean"
  and "mind-blown" reactions still count in the total and show under who
  reacted, but can't be chosen any more. A person has one reaction per post; tapping
  another moves it and tapping yours removes it. The chosen one takes its
  kind's colour.
- **Home** (`components/posts/home-feed.tsx`): signed-in readers get two
  tabs of equal width, For you and Following, and the last one chosen is
  remembered on the device. Signed out, Home is For you only. A Following
  post that arrived through a followed repository, topic or language (or a
  repost) shows a context line above the author: a repository, hash, `<>`
  (or repost) icon in the avatar column and the repository name, the
  topic or language (linking to its page), or the reposter's @login.
- **Repository follow** (`components/repos/repo-follow-button.tsx`): an eye
  icon and the follower count in a pill beside the GitHub link. Following
  fills the pill with `accent-soft` and turns the eye accent. Topic and
  language pages have the same pill on the right of their header
  (`components/discovery/tag-follow-button.tsx`).
- **Who to read** (`components/people/who-to-read.tsx`): signed in, a
  person glyph and serif title, then rows of a 40px avatar, the name in
  semibold over one line of why in ink-3 ("Maintains vercel/ms", "Posts
  about rust", "You reply to them"), a Follow pill and an × that drops the
  person for good. Three in the right rail (after "New this week", or
  after "Start here" on Explore), five above the empty Following feed's
  note. Following someone takes them off the list at once.
- **GitHub network card** (`components/people/github-network.tsx`, F55):
  under the home composer, the GitHub mark in ink-2, a serif title and one
  line in ink-2, an × at the top right. Before GitHub was read: "Find
  people you follow on GitHub" and a small primary "Find people" ("Looking…"
  while it runs). After: "People you follow on GitHub are here", then rows
  indented to the title of a ticked checkbox (`accent-color` accent), a
  32px avatar, the name in semibold over `@login` in ink-3; five at first,
  "Show all N" in accent for the rest; and "Follow N" for the ticked ones.
  The result replaces the line ("Following 4 people from GitHub.", or
  nobody here yet), and the card goes when nobody is left or it is closed.
  Starred repositories discussed here (8.2) follow as a second list under
  "Repositories you starred, discussed here": a 32px outlined square with
  the repository glyph, `owner/repo` in mono and "N followers here", and
  "Follow N repositories". With no people, the repositories are the card
  and its title says so.
- **README badge** (F55, 8.3, `lib/badge.ts`): 20px high, 3px corners, in
  the shields.io shape so it sits with other badges. Left: the mark's lines
  and amber bubble (no square) and "OpenHub" in paper on ink `#1f1e1c`.
  Right: "discuss", "12 posts" or "100+ posts" in ink on the mark's amber
  `#f2c14e`; "not found" in white on grey. Text is 11px Geist, falling back
  to Verdana, fitted with `textLength`. In the repository header,
  "README badge" (the embed glyph) sits at the end of the stats row and
  turns to "Copied" with a check for two seconds.
- **Open an issue on GitHub** (F55, 8.4): a post-menu item with the GitHub
  mark, after "Copy embed code", on posts that quote a repository's code or
  a change. It opens GitHub in a new tab.
- **New releases** (F55, 8.5, `components/repos/new-releases.tsx`): at the
  top of the Following feed, "New releases" in 13px semibold ink-2, then a
  row per release: a 36px outlined square with the tag glyph in accent,
  `owner/repo` in mono ink-2 and the age, the tag in semibold with the
  release title after a dot in ink-2 (both truncate) and an external-link
  glyph to GitHub's notes, and a "Discuss" pill (reply glyph) on the right.
- **Gist import** (F55, 8.6): in "your own code", a 36px link button after
  Upload (accent border while open) opens a row under the title: a mono
  "gist.github.com/you/…" field and an outline "Import" ("Importing…").
  Enter imports. Problems show in the field's red status line.
- **Sponsor link** (F55, 8.7): on an owner page with a GitHub Sponsors
  listing, a pill before the GitHub button: the outline heart in the like
  colour and "Sponsor"; on phones the heart alone in a 36px circle.
- **Joined notification** (F55): the GitHub mark in ink-2 as the kind icon,
  "Ana Lima joined OpenHub", "You follow them on GitHub" in ink-3 under
  it, and a Follow pill on the right when it is about one person.
- **Repository filters** (`components/discovery/repo-filters.tsx`): under
  Explore's Repositories tab, a `ChipRow` of outline pills: Language
  (`<>`), Stars (star) and the order are menus, Active (clock) and
  Discussed (reply glyph) toggle. Set pills are accent on `accent-soft`;
  an × at the end clears them. One sideways row on phones. A result with
  OpenHub posts shows an accent reply glyph and the count beside its
  stars and language.
- **Your topics** (`components/discovery/followed-tags.tsx`): signed in,
  Explore lists the topics and languages you follow as tag chips under an
  eye glyph, above "Start here": in the right rail from 1024px (wrapping),
  and in the page below that (one sideways row on phones).
- **Threads:** a reply's page shows its ancestors above it, joined by a 2px
  line under the avatars, then the post, the reply box and its direct
  replies. A reply with its own replies shows "Show N replies". A deleted
  post with replies is a tombstone: a dashed avatar outline and "This post
  was deleted by its author." on a sunken pill.
- **Tabs** (`components/ui/tabs.tsx`): under a page header, the active tab
  semibold with a 3px accent underline. Route tabs (Followers / Following /
  Repositories) are links; in-place tabs (Notifications, Reactions) are buttons.
- **Follow button:** a solid pill "Follow", or an outline "Following" that
  turns into a red "Unfollow" on hover.
- **Post menu** ("…" in a post's header, signed in): Delete on your own
  posts; on others', Mute @x, Mute owner/repo (when it quotes code), and in
  danger red Block @x (which asks to confirm) and Report post.
- **Explore search:** one box ("Search posts, people, repositories") in
  Explore and the right rail. With a query, tabs Posts, People and
  Repositories sit under it; a repository-style query opens on
  Repositories. People rows are the avatar, name and @login.
- **Good first reads** (`components/discovery/readable-picks.tsx`): on
  Explore without a query, after "Most discussed" and before "New this
  week": an accent book glyph and serif title, then five rows like
  `RepoRow` (avatar, `owner/` and name, two lines of description, stars
  and language) with the reasons as small mono chips on `sunken`
  ("small", "tests", "README", "license", "active"). An accent count and
  chevron lead to `/explore/reads`: every pick under a row of language
  chips. Admins get an eye-off button on each row, and a "Hidden" list
  with an eye to show each again.
- **Trending** (`components/discovery/trending.tsx`): Explore without a
  query opens with "Trending", a serif heading with an accent outline
  trend glyph, and five post cards; an accent chevron with the remaining
  count shows the rest (up to 30). "Most discussed" follows, with a reply
  glyph: numbered rows with a repository glyph, `owner/` in `ink-2`, the
  name in semibold, and the week's post count with a reply glyph on the
  right. Both hide when empty. "Start here" (a hash glyph) follows: the
  starting-point searches as mono pills, one sideways-scrolling row on
  phones. From 1024px they move to the right rail
  (`components/discovery/starting-points.tsx`), which Explore otherwise
  leaves empty. Then GitHub's "New this week" (a sparkle glyph). An `owner/repo`
  query offers the repository with a repository glyph above the results.
  The right rail's "New this week" has the same glyph and a chevron to
  Explore, and is left out when GitHub has nothing new. On Explore the rail
  drops its search and "New this week", which the page already shows.
- **Topics and languages** (`components/discovery/tags.tsx`): `/t/<topic>`
  and `/lang/<language>` have a back button, the name after an accent
  outline glyph (a hash for topics, `<>` for languages) and a subtitle
  "42 posts · 30d", then tabs: Latest (the newest posts), Top (the best of
  30 days as post cards), Repositories (a numbered list like Trending's
  "Most discussed", with a reply glyph and the post count) and People (the
  repository hub's person rows: avatar, name, handle, post count, Follow).
  An empty ranked tab says the lists are ranked every hour. Tag chips are 28px outline pills with
  the glyph and the lowercased name, accent on hover. They sit under the
  repository header's stats (from GitHub's topics; one sideways-scrolling
  row on phones, wrapping from `sm` up) and under a top-level post on its
  page. The repository's language in the header links to its page.
- **Library** (`/snippets`, `components/snippets/`; "Library" with a stack
  glyph in the side nav, and a stack button on your own profile on phones):
  newest first, with repository chips once there are two. Each card is a
  line in `ink-3` (a fork icon and "from @x", or "from a deleted post", then
  the date) with a "…" menu (Share in a post, Edit lines, Edit note, Delete
  snippet), the source card, and the note in Newsreader. Tapping the note
  edits it in place; without one, a quiet "Add a note". Edit lines swaps
  the code for a small sunken form with two mono number fields. The
  reader's selection toolbar has an outline Save icon after Discuss that
  turns accent with the heavier stroke once saved. A post's "…" menu has
  Save to library (a submenu of files when it quotes several).
- **Collections** (`components/collections/`): `/u/<login>/c/<slug>` has a
  plain header ("Collection", the owner's @login, a "…" menu: Edit
  collection and Delete collection for the owner, Report collection for
  others), then the title in Newsreader at 28px, the owner with a small
  avatar, the item count and a lock with "Private" when private, and the
  description. The owner sees a sunken note when it is held, or a red one
  when removed. Items are numbered in mono `ink-3`, with a fork credit on
  forked snippets. The owner gets a drag handle (768px and up) and a "…"
  per item (Move up, Move down, Edit note, Remove from collection); others
  get an outline Save icon on snippets, accent once saved. An item's
  public note is in Newsreader above its code or post; a post the viewer
  can't see is a sunken "This post is unavailable." Lists of collections
  are rows with the title in Newsreader, a lock when private, the count
  on the right, a Held or Removed chip and two lines of description. The
  library has Snippets and Collections tabs, the latter with an outline
  "+ New collection". Collections is a profile tab. "Add to collection" in snippet and post menus is a submenu
  of your collections (those already holding it accent with a check) and
  New collection. The New and Edit collection dialog has a title, a
  description with a counter near the limit, and a Public checkbox that
  says what becomes visible.
- **Bookmark folders** (`components/bookmarks/`): `/bookmarks` opens with a
  row of chips that scrolls sideways: All, each folder with its count in
  `ink-3`, and a dashed + for a new folder. The open chip is accent on
  `accent-soft`. With a folder open, a "…" outside the scrolling row offers
  Rename folder and, in danger red, Delete folder (which says its posts stay
  saved). A saved post's "…" menu starts with Move to folder, a submenu of
  folders (the current one accent with a check; picking it again takes the
  post out) and New folder. Names are asked for in a small native dialog
  (`components/ui/name-dialog.tsx`): a serif title, one field, Cancel and
  a solid action.
- **Reader discussion markers** (`components/reader/discussions-panel.tsx`):
  lines that posts quote at this commit use the `data-commented` style, an
  accent line number with a thin accent rule in the gutter. The file bar has
  an accent speech-bubble count; it opens the posts as a 420px side panel
  from `md` up and as a bottom sheet (85dvh, rounded top) on phones. Rows
  show the avatar, name, time, two lines of the post in Newsreader, the
  quoted ranges in mono and the reply count. Posts at other commits follow
  under a sunken "At other commits" label. With lines selected, the
  selection toolbar adds an accent bubble count for posts about those
  lines; it opens the panel filtered, with a mono `lines 14–16 ×` chip that
  clears the filter. Raw and Wrap in the file bar are icon buttons.
- **Copy as image** (`components/posts/share-items.tsx`): the reader's
  selection toolbar has an outline picture icon after Save, and a post's
  "…" menu has "Copy as image" (a submenu of files when it quotes several).
  Both put a PNG on the clipboard, or download it where the browser can't
  copy images; the icon becomes an accent check, the item says "Image
  copied" or "Image saved", and a failure turns it danger red. On phones the
  toolbar's Discuss is icon-only, like Permalink and GitHub.
- **Embeds** (`lib/embed.ts`): "Copy embed code" (an outline frame with
  `< >`) follows Copy as image in a post's menu and copies an iframe and
  `embed.js`. The embed is a 12px-corner `surface` card with a 1px `line`
  border on a transparent page, up to 550px wide: a 36px avatar, the name
  and "@login · date", the OpenHub mark on the right; the text in the serif
  at 18px; the first excerpt in a bordered code card (repository and path,
  a ↗ to GitHub, numbered highlighted lines scrolling past 420px, and a
  mono footer with lines, ref, commit, licence and "+N files"); a diff,
  images, poll results or the quoted post as in the app; then the reaction
  and reply counts and "OpenHub" in the serif. System fonts stand in for
  Geist and Newsreader. It follows the reader's colour scheme, or
  `?theme=light|dark`.
- **Profile** (`components/posts/profile-view.tsx`): under the name, the
  bio in Geist Sans, then up to three language chips (the tag chips' `<>`
  pills, linking to `/lang/<language>`) for the languages of the person's
  own public GitHub repositories, which appear once GitHub answers, then a
  row with the website (an outline link icon, accent) and the join date.
  Route tabs Posts, Replies, Likes and Collections; all four fit a phone.
  Likes lists the posts the person loved, newest first. It is always on
  your own profile, under a line with a lock ("Only you can see your
  likes. Change") while private, and on others' only once they make it
  public; opened by URL while private it says "@x keeps their likes
  private." Hidden languages leave no gap.
  The pinned post leads Posts with a "Pinned" tag above it: a small
  accent pill on `accent-soft` with the pin, aligned with the author's
  name. Your own profile has an outline pencil button that opens Edit
  profile; on phones its row also holds Bookmarks, Library and Sign out.
  "Pin to profile" / "Unpin from profile" is in your own post's "…" menu.
- **Edit profile** (`components/settings/profile-settings.tsx`,
  `/settings/profile`, also in the account menu): the header has the title
  and a solid Save pill, disabled until something changes, which turns
  into an accent check and "Saved". Then sections with serif titles,
  separated by rules: your avatar, name and @login over a sunken note with
  the GitHub mark saying they come from GitHub, and an accent "Change on
  GitHub ↗"; About (Bio with its counter, Website with a link glyph in the
  field); On your profile (rows of an outline glyph, a title, a line in
  ink-3 and a switch: Public likes with the heart, Top languages with
  `<>`; the glyph turns accent when on); Settings (link rows with a chevron to
  Privacy and, for moderators, Moderation). ⌘/Ctrl+Enter saves.
- **Switch** (`components/ui/switch.tsx`): 40×24, a sunken track with a
  strong-line border and an ink-3 knob when off, an accent track with a
  surface knob when on.
- **Profile menu** (`components/people/profile-menu.tsx`): a 32px "…" pill
  beside Follow with Mute / Unmute and Block / Unblock. A profile you block
  shows "You blocked @x", a line on what that means and an Unblock button
  instead of posts and Follow; one that blocks you shows "@x blocked you."
- **Report** ("Report post" in the post menu, "Report @x" in the profile
  menu, "Report collection" in a collection's menu, all in danger red): a native modal dialog with five reasons as
  radio rows (Spam, Harassment or abuse, Private or leaked code,
  Impersonation, Something else), an optional note, and Cancel / Report.
  Sending shows "Thanks for telling us" with Done.
- **Held posts:** a held post's author sees a sunken note under the header:
  "Held for review. Only you can see this until a moderator approves it."
- **Moderation** (`components/moderation/moderation-view.tsx`,
  `/admin/reports`, moderators only, from the account menu or a lock pill on
  your own profile on phones): tabs Reports and Log. Each report group
  shows the count, reason chips and the age, the post (in a bordered card
  with Held / Removed / Author suspended chips), the collection (a
  Collection chip, the owner, items, Private / Held / Removed / Owner
  suspended chips, the title in Newsreader and the description) or the
  account, reporters' notes, a note field for the log, and text buttons:
  Dismiss, Approve (held posts and collections), Remove post or Remove
  collection and Suspend in danger red, the last two after a
  confirm. The log reads "@mod removed “…” · 2h" with Restore or Unsuspend
  while the action is in effect.
- **Privacy settings** (`components/settings/privacy-view.tsx`,
  `/settings/privacy`): tabs Blocked, Muted, Repos and Words (short enough
  that all five fit a phone with GitHub), each
  with one line on what it does. People rows have an outline Unblock or
  Unmute pill (text, because an icon would be ambiguous there); repository
  and word rows have an × icon. Words has a field and a Mute button on top.
  Where the deployment keeps people's own GitHub tokens, a fifth tab,
  GitHub, says what the token is for and shows one row: the GitHub mark,
  "Connected" (with an accent check) or "Not connected", and an outline
  Connect or Disconnect pill. Signing in passes through GitHub a second time
  with nothing to click. Reached from the account menu, and from Edit
  profile's Settings section.
- **Notifications:** one row per group, with the kind's icon in a 40px
  column, up to three overlapping avatars, "Ana and 4 others reacted to your
  post", the time, and two lines of the post. Unread rows have a 3px accent
  bar on the left. The bell carries an accent badge with the unread count,
  in the side navigation and the tab bar. Alerts from OpenHub itself have no
  avatars: a code alert (F29) is the change icon in TIL amber, "Code you
  saved changed" (or "…was deleted", "…is no longer available") in
  semibold with the time, and `owner/repo · path:12–18` in mono ink-2. The
  header's bell icon opens Settings → Alerts: one switch row per kind. A
  watch alert (F50) is the repository icon in accent with "5 new posts
  about tokio-rs/tokio" and "A repository you follow" in ink-3; the digest
  is the book icon with "Your week in what you follow" and the dates.
- **Tours** (F38): a tour's page is a collection page titled "Tour", with
  "5 steps", an accent "☆ Staff pick" when chosen, a dark "Start the tour"
  pill with the tour icon (a winding path between two points) and "Through
  `owner/repo`". Each item is headed by an accent "Step 2" link; a file step
  is a bordered card with the path and lines in mono and the repository,
  branch and short commit in ink-3, and a chevron at its right end
  (`Show code`, turning up once open) unfolds the step's lines under that
  header: the snippet's code view with real line numbers, folded after 40
  lines; four pulsing bars while loading; the error with an accent "Try
  again" when it fails; and for a whole file the first 60 lines with an
  accent "Open in the reader" row and "340 more lines" in mono ink-3. Long
  lines scroll sideways inside the card. The owner sees a drag handle (six
  dots, 36px round) before each item's "…" on every width: dragging lifts
  the row with a rounded border and a shadow and follows the pointer, a
  2px accent line marks where it will land, and the page scrolls when the
  pointer nears the top or bottom; the arrow keys move a focused handle's
  item. A note turns faintly sunken on hover and opens its editor when
  clicked; an item without one shows a quiet "✎ Add a note" in ink-3. Once
  this device has read past step 1, "Start the tour" becomes "Continue at
  step 4" (the same dark pill) with an outline "Start over" beside it.
  Under the last step the owner gets "Add
  a step": a mono link field with an outline "Pick lines in the reader"
  button (the tour icon alone on phones), the pasted link's preview under it
  (the file card with its path and lines, the repository and commit, and
  its first lines in the code view, folded after 8), a quiet hint when the
  text isn't a file link, a danger line when it is from another repository,
  then a Newsreader note and "Add step". In the reader, while lines are
  being picked for a tour, the selection toolbar adds an outline "Add to
  tour" with the tour icon. The step
  page (`/u/<login>/c/<slug>/tour/<n>`) uses the reader's wide frame: a
  sticky bar with a close ×, the tour icon, the title and "Step 3 of 5"
  with a chevron (a rounded button that opens the outline). Under it a
  progress strip: one segment per step, 14px tall to tap with a 3px rounded
  bar inside (5px for the current step and on hover), accent for the
  current step, accent at 45% for read steps behind it, ink-3 at 60% for
  read steps ahead, line-strong for unread ones, each with "Step 4: <title>"
  as its tooltip. Past 40 steps the strip is one 3px bar filled in accent to
  the current step. The outline lists every step: the number in ink-3
  (accent and bold for the current step, on an accent-soft row), the title
  (the note's first sentence, else the path, else "A post" / "A snippet")
  and the path and lines in mono ink-3, with an accent check at the right of
  read steps. From 768px it drops down under the button as a 400px rounded
  card with a shadow; on phones it is a sheet from the bottom with a grab
  bar, "Steps" and a close ×, over a dimmed page. The step's selected
  lines pulse twice (an amber wash over the mark) on arrival and on "Show
  the lines", not under reduced motion;
  the file in the reader's code view with the step's lines selected; and
  from 1024px a 360px panel on the right with "Step 3", the path, the note
  in Newsreader and Back (outline) / Next (dark) pills, an accent "◎ Show
  the lines" under the path for a file step with lines, with "[ and ] move
  between steps" under them. Below 1024px the note is a sheet above the tab
  bar: two lines of the note (tap to open to half the screen) and Back /
  Next with the target icon ("Show the lines") centred between them;
  swiping the sheet left or right goes to Next or Back. The reader's
  selection toolbar sits above it. The last step's Next
  reads Finish. Explore lists staff picks under "Tours" after Good first
  reads, and a repository's page lists its public tours above Discussion;
  each row has the tour icon, the title in Newsreader, two lines of
  description, and the author, steps and (on Explore) the repository.
  Tours are advertised in three places. Explore opens with "Tours" (above
  Trending): the staff picks as 260px cards in a row that scrolls sideways
  with snap, "All tours ›" in accent at the right of the title and "Famous
  codebases explained one file at a time." under it. Each card is a
  bordered rounded-2xl `surface` card: the tour icon in accent, the area and
  step count in ink-3, the title in Newsreader (two lines), three lines of
  description and the repository in mono at the foot. The same strip sits
  in the home feed's For you after the third post (or above "No posts
  yet."), and the signed-out introduction has an outline "Take a tour"
  button beside Explore. The landing page has "02 Tours" after the reader:
  "Not sure where to start? Take a tour.", six cards (the first tour of six
  areas, each opening the library on its area) in three columns, two on a
  tablet and one on a phone, and a dark "Browse all tours →" button. The library (`/explore/tours`) has a header with the
  back arrow, the tour icon and "Tours", "Codebases explained one file at a
  time" under it, then a row of filter chips (All, then the ten areas,
  scrolling sideways on phones) and the same tour rows, twenty at a time
  with the accent chevron for more. The landing page's top bar and footer
  link "Tours" beside Explore.
- **Maintainer badges** (F47, `components/posts/role-badge.tsx`): an
  outline shield with a check, 16px, right after the author's name in both
  post headers and in a repository's People tab, before the @login. Accent
  for "Maintainer of owner/repo" (the owner, or a public member of the
  owning organization: "…, as a member of owner"); ink-2 for "Top
  contributor to owner/repo". No text beside it: the words are its tooltip
  and screen-reader label. A long name truncates before the badge, which
  never wraps or shrinks.
- **Your week** (F50, `components/digest/digest-view.tsx`,
  `/digest/<2026-W50>`): the header reads "Your week" over the dates
  ("Dec 7 – 13"). Each followed repository, then each followed topic or
  language, busiest first, gets a section: a tinted row with its icon, the
  name in mono linking to its page, and "12 posts" (or "50+ posts") on the
  right, then its top three post cards. A post appears once. Under the
  last section, "Week before" and (once it has begun) "Week after" links.
- **Changes to saved code** (F29, `components/snippets/snippet-changes.tsx`,
  `/snippets/<id>/changes`): the path in mono and a line such as "**Changed**
  on `main` at `9c8b7a6`, checked 1h ago", then "Saved" and "Now" code
  cards, side by side from md up and stacked on phones, each headed by its
  short SHA and lines in mono ink-3. Lines that differ are highlighted on
  the "Now" side. Under a hairline: "Save at 9c8b7a6" (primary), "Post this
  change" (outline) and "Open in reader" (ghost). A deleted file or lost
  repository shows a dashed box saying so. In the library, a changed
  snippet has a small bordered pill in TIL amber ("Changed", "Moved",
  "File deleted", "No longer available") beside its date, linking there.

- **GitHub owner pages** (F53, `components/owners/`, `/repos/<owner>`): a
  1012px column in the reader's wide frame. The header has a 72px avatar
  (56px on phones; rounded-xl for an organization, round for a person),
  the name in Newsreader 28px (24px on phones), the login in mono ink-3
  with an "Organization" pill, and on the right "On OpenHub" (accent on
  accent-soft, to their profile) with Follow when the account has joined,
  and a round outline GitHub button. Under it the bio in 15px, then a
  13px ink-3 meta line with outline icons: company (an "@org" in it links
  to that organization's page), location, website (accent), followers and
  following, public repositories, and "On GitHub since August 2016". Tabs
  follow. Repositories: a round "Find a repository…" field, a chip row
  with Type, Language and Order menus (accent when set), then rows with
  the name in 15px semibold, Fork and Archived as hairline pills, two
  lines of description, and stars, language, license (hidden on phones),
  "Updated 3d" and OpenHub posts. "Show more" is an outline pill.
  OpenHub profiles' GitHub button opens this page. Overview (the default
  tab): the profile README in a bordered card headed by its path in mono
  ink-3 ("ana / README.md"), rendered as a repository README; then
  "Pinned" (pin icon) or "Popular repositories" (trending icon) as a
  section title over bordered cards, two columns from 768px: a repository
  glyph, the name in accent semibold (`owner/name` for another owner's),
  Fork and Archived pills, two lines of description ("No description" in
  ink-3), and a language dot in GitHub's colour (neutral when unknown),
  stars and forks. Contributions (people only): "**1,234** contributions
  in the last year" with a Year chip menu on the right; a bordered card
  holding the calendar: 11px squares with 3px gaps and 2px corners, Sunday
  on top, Mon/Wed/Fri labels that stay put while it scrolls, month labels
  over the columns, and a "Less ▢▢▢▢▢ More" key. Colours are `.cal-day`
  steps in `globals.css`: the sunken tone, then 25, 50, 75 and 100% of
  the accent over it. On phones it scrolls sideways and opens at the
  latest week. Each square's title reads "4 contributions on Mar 3". Then
  "Most commits in the last year": rows of `owner/name` and a one-line
  description, with "412 commits" on the right. Activity (people only):
  days headed "Today", "Yesterday", a weekday or "Nov 24" in 13px ink-2,
  each over hairline rows: a 28px sunken circle with an outline icon
  (commit, pull request, merge, tag, repository), a 14px medium title
  ("Pushed 3 commits to `main`" with the branch in mono, a pull request's
  or release's title, "Created scratch"), and a 13px ink-3 line naming the
  repository ("Opened #7104 in tokio-rs/tokio", "In kit · the last commit
  message"; the name alone when it is theirs). "GitHub keeps 90 days of
  public activity." closes the list. People (organizations):
  rows of a 40px avatar and the login in semibold, linking to that
  person's GitHub page here, with a small "On OpenHub" pill (accent on
  accent-soft) to their profile when they've joined; "Show more" below. On
  OpenHub: "Discussed here" (reply icon) rows of the repository name and
  "12 posts"; "Tours" (tour icon) as tour rows with the repository;
  "Newest posts" (clock icon) as post cards. On phones the tab row scrolls
  sideways and opens with the active tab in view.

- **Tagging people** (F54, `components/posts/mention-picker.tsx`): typing
  `@` in a post field, or in a public collection's description or notes,
  opens a list under the line (above it near the bottom of the screen):
  a rounded-xl bordered card on `bg` with a soft shadow, 288px wide at the
  `@`, or as wide as the field on phones. Groups are headed in 11px ink-3
  ("In this conversation" or "In this collection", "Following", "People").
  Rows have a 28px avatar, the name in 14px semibold, the maintainer
  shield when they maintain the repository being discussed, and `@login`
  in 13px ink-3. The highlighted row is `sunken`. ↑ and ↓ move, Enter or
  Tab inserts `@login `, and Escape closes only the list. The textarea keeps
  its textbox role and points at the highlighted row with
  `aria-activedescendant` (ARIA allows no combobox role on a textarea). Past ten tags,
  a 12px ink-3 line under the field reads "Only the first 10 people tagged
  are notified." A mention in a collection reads "Ana mentioned you in a
  tour" in Notifications, with the collection's title in Newsreader below.

### Share cards

`lib/og.tsx`, 1200×630, always in the light palette (`paper` ground,
`surface` cards, `line` borders) with 56px top and 64px side margins. A post
card has the author (a 64px initial circle, the name in Geist Sans semibold
and the @login in ink-3), the text in Newsreader (50px alone, 38px above
code), then a bordered 18px-corner box: its header (repository ·
path:lines, or path +added −removed) over up to seven lines in Geist Mono
21px, diff lines tinted `added` / `removed`. The foot has the OpenHub mark
and wordmark on the left and the repository in ink-3 on the right. Profile
cards put the bio in the serif and the counts at the bottom; collection
cards lead with "A collection by @login", the title at 64px and the
description in Geist Sans. Anything not public shows the tagline alone
("Somebody should read the code.", `SITE_TAGLINE` in `lib/site.ts`).

The site card (`SiteCardImage`, for the landing page and every page without
its own card) puts the mark and wordmark at the top left, then the tagline,
"Somebody should read the code.", in Newsreader at 80px on three lines
(Somebody / should / read the code.), and the line under it in Geist Sans
26px ink-2. On the right a code box runs off the edge: `ana/tempo / src/parse.ts`,
lines 13–23 in Geist Mono 18px, lines 14–18 on a pale amber ground with a
4px amber-deep edge, as on the landing page. Kenji Sato's "Why 64 and not
100?" sits over its foot in a second box. The bottom left stays empty: X
lays the page title over that corner. Every card's mark is the one from
`app/icon.svg`.

Snippet images (`renderCodeImage`) share the palette: 48px margins,
`owner/repo` in ink-3 and the path in Geist Mono over a bordered 18px-corner
panel of code at 22px on a 34px line, numbers right-aligned in ink-3, and the
mark and wordmark at the foot with `L10–27 @ abc1234` on the right.
