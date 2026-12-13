# Phase 2: conversation and snippets

Phase 1 made OpenHub a network. Phase 2 makes the conversation about code
deeper and gives readers somewhere to keep what they find:

- posts with several snippets;
- threads;
- replies about specific lines;
- questions with accepted answers;
- bookmark folders;
- a snippet library with notes, forks and collections.

Each item below is one issue: a vertical slice that ships on its own and
keeps typecheck, lint, tests and the production build green. Sizes are rough:
**S** ≈ half a day, **M** ≈ 1–2 days, **L** ≈ 3+ days. The rules in
[the plan](README.md#what-stays-true) and the [checks for every
issue](phase-0-1.md#checks-for-every-issue) apply to all of them. The most
important rule: the client sends coordinates, and the server fetches every
excerpt from GitHub at a full commit SHA.

No item needs a production migration. Every new field is optional, and every
new index is on a new field or a new table.

---

### 2.0 One way to fetch code — S (done)

**Why:** saving snippets, posts with several snippets and threads all fetch
code. Today that logic lives inside `publishWithSource`.

- Move the checks and the fetch into `convex/quote.ts`:
  `fetchSources(ctx, refs: SourceRef[]): Promise<PostSource[]>`.
  - The checks are the same as today: repository name, full SHA, safe path,
    line range, at most 120 lines and 12,000 characters per excerpt, at most
    2 MB per file, no binary files, and a refusal for private repositories.
  - Within one call, each file is fetched once, and each repository's
    metadata is fetched once.
- Add `vSourceRef` to `convex/model.ts`. It holds only the coordinates:
  `owner`, `repo`, `commitSha`, `ref`, `path`, `startLine` and `endLine`.
  Actions accept these and never accept code.
- Add a `fetch` rate limit (120/hour, 40/hour for new accounts). It is spent
  **before** GitHub is called, so failing requests can't be used to hammer
  GitHub. Today `publishWithSource` only checks the post limit after it has
  already fetched.
- `publishWithSource` keeps its arguments, so pages that are already open
  still work. Internally it calls `fetchSources`.

**Done when:** the existing source-post tests pass unchanged, and new tests
cover the `fetch` limit, the once-per-file fetch, and a private-repository
refusal.

### 2.1 Several snippets in one post (F10) — M (done)

- **Limits:**
  - at most 4 sources per post;
  - at most 200 lines and 24,000 characters in total (`MAX_POST_SOURCES`
    and `MAX_POST_LINES` in `lib/source.ts`);
  - each source still at most 120 lines.

  Sources can come from different public repositories, so two
  implementations can be compared.
- **Write:** a `posts.publish({ body, sources: SourceRef[], replyToId, quoteOfId })`
  action, built on `fetchSources`. `publishWithSource` becomes a thin
  wrapper around it. `posts.repoKey` stays the **first** source's
  repository: that decides the repository discussion it appears in and the
  repository fan-out.
  - Posts that quote other files arrive with F41 (phase 3), which adds a
    `postSources { postId, repoKey, path, sourceIndex }` table with a
    backfill. Nothing in phase 2 reads by file, so the table waits until
    then.
- **Composer:** a post is built from a list of sources, kept in the URL as
  repeated `s` parameters.
  - `formatSourceParam` and `parseSourceParam` in `lib/source.ts` encode
    the coordinates as `owner|repo|sha|ref|path|start|end`.
  - The old `owner`/`repo`/`sha`/`path`/`start`/`end` parameters are read
    as the first `s`.
  - The compose page loads each source's preview on the server, as it does
    today.
  - **Add code** (an outline icon in the composer's toolbar) asks for a
    GitHub link to lines. It reuses the `?link=` parsing in
    `parseGitHubBlobUrl`.
  - Each source card in the composer has a remove (×) button.
- **From the reader:** the composer keeps its draft (text and `s` list) in
  `sessionStorage`. While a draft exists, the reader's selection toolbar
  shows **Add to post** next to Discuss, which returns to the composer with
  the selection appended. The draft holds coordinates only; the server
  fetches the code again when publishing.
- **Display:**
  - `PostCard` shows one source as today.
  - With 2 or more sources, a feed card shows a tab strip above a single
    `SourceCard`. Each tab is the file's name and line label in Geist Mono,
    and the strip scrolls sideways at 390px. The post page shows the sources
    stacked.
  - `QuotedPost` shows the first source and a "+N" tag.

**Done when:**
- tests cover the source, line and character limits;
- a mix of repositories publishes;
- a private source fails the whole post;
- a stale page's `publishWithSource` call still works;
- the tab strip is checked at 390px with 4 long file names.

### 2.2 Threads (F11) — M (done)

**Model:** a thread is a top-level post followed by its author's own replies,
each one replying to the previous part.

- **Fields:**
  - `posts.threadIndex` (1, 2, 3… on each continuation; absent on everything
    else);
  - `posts.threadCount` on the top-level post, kept by triggers;
  - index `by_root_thread` `["rootId", "threadIndex"]`.
- **When a reply is a continuation:** when its author wrote the parent, and
  the parent is the top-level post or the thread's last part. Replying to
  yourself anywhere else is a normal reply. The insert trigger sets
  `threadIndex` and bumps `threadCount`. A thread has at most 25 parts.
- **Write:**
  - `posts.publishThread({ parts: [{ body, sources }], quoteOfId })`, at
    most 10 parts per call.
  - Every source in every part is fetched first, then one internal mutation
    inserts the whole chain. A thread is published completely or not at all.
  - It spends one `post` token per part (the rate limiter's `count`), so a
    thread can't get round the hourly limit.
  - Only the first part may quote. Each part's mentions notify as usual.
- **Continuing later:** replying to your own last part is a continuation,
  so a thread can grow after it's published.
- **Read:**
  - `posts.thread({ rootId })` returns the parts in order, via
    `by_root_thread`, through `toVisibleViews` with `THREAD` (deleted parts
    show as tombstones).
  - `posts.replies` on the top-level post leaves out the first part, because
    the thread already shows it.
- **Composer:** a **+** under the text adds a part, and each part has its own
  text, sources and remove button. The publish button reads "Post all" when
  there is more than one part.
- **Display:**
  - The post page shows the top-level post, then the parts joined by the
    thread line `variant="reply"` already draws, then other replies.
  - In feeds, only the top-level post appears (replies don't fan out), with
    a "Show this thread" link under its body. This is
    one of the few places where text is needed.

**Done when:**
- tests cover an all-or-nothing publish when one source fails;
- `threadIndex` is set for continuations and not for other self-replies;
- `threadCount` stays exact after deleting a part;
- the rate limit counts each part;
- a blocked viewer sees none of it.

### 2.3 Line comments (F22) — M (done)

**Model:** a reply can point at lines of its parent's code.

- **Fields:**
  - `posts.anchor` `{ sourceIndex, startLine, endLine } | null`, on replies
    only;
  - index `by_anchor` `["replyToId", "anchor.sourceIndex", "anchor.startLine", "anchor.endLine"]`.
- **Write:** `posts.reply` accepts an `anchor`, so line comments are text
  replies (built: they are about code already on the page). The server
  checks that:
  - the parent has that source;
  - the lines lie inside the source's range;
  - the range is at most 120 lines.
- **Markers:** the parent keeps `anchorCounts`, a list of at most 50 entries
  of `{ sourceIndex, startLine, endLine, count }`, kept by the replies
  trigger. Markers therefore come with the post itself and need no query.
  Once a post has 50 ranges, further line comments are still saved and
  listed, but get no new marker.
- **UI:**
  - On the post page, the lines of a `SourceCard` can be selected (click a
    line number, shift-click to extend), using the same selection logic as
    the reader's `CodeViewer`, moved into a shared hook.
  - A small toolbar offers Reply (the reply icon) and Copy link. The reply
    box then shows a chip such as "L12–14" with a ×.
  - An anchored reply shows a few of the parent's lines above its text,
    taken from the code the parent already stores, so there's no fetch.
  - Each marked range's line numbers turn accent, and a row of chips under
    the snippet (range, reply icon, count) lists them: a count in the gutter
    would sit under long lines that scroll sideways (changed when built).
    A chip lists those replies, via `posts.repliesAt` on `by_anchor`,
    paginated, in a panel under the snippet.
  - `/posts/<id>#c-<source>-<start>-<end>` opens that panel directly.

**Done when:**
- tests cover rejected anchors (missing source, lines outside the range);
- `anchorCounts` goes up and down, with deletes;
- the 50-range cap holds;
- `repliesAt` hides blocked authors;
- the selection works with touch at 390px.

### 2.4 Questions and accepted answers (F24) — M (done)

- **Fields:**
  - `posts.kind` (`"question"`; absent means an ordinary post), on top-level
    posts only;
  - `posts.acceptedReplyId`;
  - index `by_repo_post_kind` `["repoKey", "kind"]`.
- **Ask:** an outline "?" toggle in the composer (on the first part of a
  thread) sets `kind: "question"`. A question card has the same icon by its
  time, and an outline check in the accent colour once it's answered.
- **Accept:** `posts.acceptAnswer({ postId, replyId | null })`.
  - Only the question's author can call it.
  - The reply must be a direct reply to the question, visible and not
    removed, and by someone else.
  - Passing `null` takes the acceptance back. Accepting a different reply
    replaces it.
  - The replies trigger clears `acceptedReplyId` if the accepted reply is
    deleted or removed.
  - A new notification kind, `answer`, tells the reply's author ("@x
    accepted your answer"). It is sent once per reply.
- **Display:**
  - The accepted reply is pinned first in the question's replies, with the
    check icon.
  - The question's author sees **Accept answer** (or **Undo accept**) in
    each direct reply's "…" menu.
  - A repository's discussion gains a Questions tab (`by_repo_post_kind`).

**Done when:**
- tests cover that only the author can accept;
- an invalid reply is refused;
- replacing and undoing an accepted answer work;
- a deleted answer clears `acceptedReplyId`;
- the `answer` notification is sent once and respects blocks.

### 2.5 Bookmark folders (F20) — S (done)

- **Tables:**
  - `bookmarkFolders { userId, name, count }` with index `by_user`;
  - `bookmarks.folderId` (optional), with index `by_user_folder`
    `["userId", "folderId"]`.
  - At most 50 folders per person; names are at most 40 characters and
    unique per person.
- **Mutations:**
  - `bookmarks.createFolder`, `renameFolder`, `deleteFolder` and
    `move({ postId, folderId | null })`.
  - A trigger keeps `count`.
  - Deleting a folder moves its bookmarks out in batches of 200, through a
    workpool job, and doesn't delete them.
- **UI:**
  - On `/bookmarks`, a row of chips at the top: All, each folder, and +. It
    scrolls sideways at 390px.
  - The "…" menu on a bookmarked post gains **Move to folder**, which opens
    a submenu of folders plus "New folder".
  - A folder's own "…" menu has Rename and Delete.
  - All stays one `by_user` query. There is no Unfiled view, so existing
    bookmarks need no backfill.

*As built:* folders also store `nameLower` (index `by_user_name`), so
names are unique whatever their case and list in name order. Picking a
post's current folder again in the submenu takes it out. Names are asked
for in a small native dialog (`components/ui/name-dialog.tsx`), which
collections reuse. The open folder lives in `?folder=` on `/bookmarks`; a
deleted or unknown folder falls back to All.

**Done when:**
- tests cover folder limits;
- moving updates both counts;
- deleting a folder keeps every bookmark;
- another person's folder can't be used.

### 2.6 Snippet library and notes (F26, F28) — M (done)

**Model:** a snippet is a private saved excerpt.

- **Tables:**
  - `snippets { ownerId, source: PostSource, repoKey, note, forkOf }` with
    indexes `by_owner` and `by_owner_repo`.
  - `note` is private Markdown of at most 2,000 characters, or null.
  - `forkOf` is set in 2.7.
  - Snippets are never public on their own. Others see them only through a
    public collection (2.8), and never see the note.
- **Save:**
  - **Save** (an outline icon) in the reader's selection toolbar calls
    `snippets.save(SourceRef)`, which fetches through `fetchSources` and
    spends a `snippet` limit (300/day).
  - Saving the same lines at the same commit twice returns the existing
    snippet.
- **Edit:**
  - `snippets.setNote`.
  - `snippets.reslice({ snippetId, startLine, endLine })`, which fetches
    again at the same SHA, so a snippet can be widened or narrowed.
  - `snippets.remove`, which also removes it from any collection.
- **Library:** `/snippets`, signed in only.
  - It is paginated and newest first, with a repository filter
    (`by_owner_repo`).
  - Each card shows the `SourceCard`, the note (rendered with the post
    renderer and edited in place), and a "…" menu: Share, Edit lines, Add
    to collection, Delete.
  - **Share** opens the composer with that snippet as an `s` parameter.
    Only the coordinates travel, and the server fetches the code again.
- **Navigation:** "Library" joins the side nav (an outline stack icon) and
  the phone profile menu, and `/snippets` joins `SIGNED_IN_ONLY` in
  `proxy.ts`.

**Done when:**
- tests cover that only the owner can read or change a snippet;
- saving twice returns the same snippet;
- reslicing outside the file fails;
- the note length is limited;
- a private repository can't be saved.

*As built:* a third index, `by_owner_lines`, finds the same lines at the
same commit, so saving twice costs no fetch. Reslicing onto lines already
saved is refused ("You already saved those lines."). The repository filter
is a chip row shown once the library spans two repositories; `snippets.repos`
walks `by_owner_repo` one `first()` per repository (at most 30). Notes and
lines are edited inline on the card; the reader's Save is an icon button
that turns accent once saved.

### 2.7 Fork a snippet (F33) — S (done)

- **Fork:** take someone else's code into your library, credited, then change
  its range or note.
  - `forkOf` is `{ kind: "post", id, sourceIndex }` or
    `{ kind: "snippet", id }`.
  - `snippets.fork` checks that you can see the original: the post passes
    `canSee`, or the snippet is in a public collection you can see. It then
    copies the source; there's no fetch, because the code came from the
    server and is pinned to its SHA.
- **Where:**
  - **Save to library** in the post menu (for each source on a post with
    several);
  - **Fork** on a snippet in someone else's public collection.
  - Saving from your own post is a plain save with no credit.
- **Display:** "from @x" under the snippet, linking to the original post or
  collection, or "from a deleted post" once it's gone. No notification and
  no count in phase 2.

**Done when:** tests cover forking an invisible post (refused), forking from
a private collection (refused), and the credit surviving the original's
deletion.

*As built (posts):* `snippets.fork({ postId, sourceIndex })` is a mutation,
since nothing is fetched. `forkOf` also stores the original author, so the
credit can name them; a post that is removed, gone or no longer visible to
the owner shows "from a deleted post". Held posts can't be forked. Save to
library stays open after a click and turns into "Saved to library" with a
check. Forking a snippet from a collection arrives with collections.

### 2.8 Collections (F27) — M (done)

- **Tables:**
  - `collections { ownerId, title, slug, description, visibility: "private" | "public", itemCount, removedAt }`
    with indexes `by_owner` and `by_owner_slug`;
  - `collectionItems { collectionId, item: { kind: "snippet" | "post", id }, note, position }`
    with indexes `by_collection_position` and `by_item`.
- **Limits:** at most 100 collections per person and 500 items per
  collection. The title is at most 80 characters, the description at most
  500, and each item's note at most 500. The slug comes from the title and is
  unique per owner.
- **Order:** `position` is a number. Inserting between two items takes the
  midpoint, so a move is one write. When the gap gets too small, a job
  renumbers the collection.
- **Mutations:** create, edit, delete (items in batches), `addItem`,
  `removeItem`, `moveItem` and `setItemNote`.
  - Only your own snippets, and posts you can see, can be added.
  - Each item's public note is separate from the snippet's private note.
- **Read:**
  - `collections.get({ login, slug })` hides a private collection from
    everyone but its owner. It also hides a collection when the owner is
    suspended, when the owner and the viewer have blocked each other, or
    when moderators removed it.
  - `collections.items` is paginated by position. Post items go through
    `canSee`, and unavailable ones show "This post is unavailable".
  - `collections.byOwner` lists a person's public collections, or all of
    them for the owner.
- **Safety:** a collection's title, description and notes are public text,
  so `vModTarget` gains `{ kind: "collection", id }`.
  - The collection's "…" menu has Report.
  - Moderators can remove a collection (`removedAt`) and restore it from
    the log.
  - New accounts' collections follow the same link rule as posts: more than
    3 links in the description means the collection stays private until
    approved.
- **Pages:**
  - `/u/<login>/c/<slug>`: the title in Newsreader, the description, then
    the items, each a `SourceCard` or `PostCard` with its note.
  - The owner gets a "…" menu on each item: Move up, Move down, Edit note
    and Remove. On desktop, items can also be dragged by a handle.
  - `/snippets` gains a Collections tab.
  - A profile shows a "Collections" count next to Followers and Following
    when the person has at least one public collection. Richer profile tabs
    come with F46.
  - Add to collection, from snippet and post menus, opens a submenu of your
    collections plus "New collection".

**Done when:**
- tests cover private collections hidden from others;
- blocked pairs and suspended owners are hidden;
- adding someone else's snippet is refused;
- ordering survives many inserts at one spot (renumbering);
- deleting a snippet removes its items;
- moderator removal and restore work.

*As built:*
- Collections also store `heldAt` and `listed` (public, not removed, not
  held), kept on every write; public lists and the profile count read
  `by_owner_listed`. Items have a third index, `by_collection_item`, so
  adding something twice returns the existing item and "Add to collection"
  can check the collections that already hold it.
- The slug is made once, from the first title, so renaming never breaks a
  link.
- Renumbering happens inside the move, not in a job: a collection has at
  most 500 items, so one mutation can rewrite them all.
- The hold is recomputed on every edit: a held collection is released once
  its description is back to three links, and an edit that adds links
  after an approval holds it again.
- `snippets.forkItem({ itemId })` forks a snippet from a collection the
  viewer can see. `forkOf` gains `{ kind: "snippet", id, collectionId,
  authorId }`, and the credit names the owner and links to the collection,
  or says "from a collection that's gone".
- A person's collections live at `/u/<login>/collections`, a fourth tab
  beside Followers, Following and Repositories, linked from the profile's
  count. The library's Collections tab is `/snippets?tab=collections`.

---

## Data model added in phase 2

```ts
posts: + threadIndex?, threadCount?                         (2.2)
       + anchor?: { sourceIndex, startLine, endLine } | null, anchorCounts?   (2.3)
       + kind?: "question", acceptedReplyId?                (2.4)
  indexes: + by_root_thread, by_anchor, by_repo_post_kind

bookmarks:       + folderId?                    + by_user_folder   (2.5)
bookmarkFolders  { userId, name, nameLower, count }  by_user, by_user_name  (2.5)
snippets         { ownerId, source, repoKey, note, forkOf }
                                                  by_owner, by_owner_repo  (2.6, 2.7)
collections      { ownerId, title, slug, description, visibility, itemCount, removedAt, heldAt, listed }
                                                  by_owner, by_owner_slug, by_owner_listed  (2.8)
collectionItems  { collectionId, item, note, position }
                                                  by_collection_position, by_collection_item, by_item  (2.8)

vNotificationKind: + "answer"                                     (2.4)
vModTarget:        + { kind: "collection", id }                   (2.8)
rate limits:       + fetch (120/hour, new 40/hour), snippet (300/day)   (2.0, 2.6)
```

## Navigation after phase 2

| Surface | Items |
| --- | --- |
| Side nav | Home, Explore, Notifications (badge), Bookmarks, Library, Profile, Write |
| Phone tab bar | Home, Explore, Notifications (badge), Profile (unchanged) |
| Profile menu (phone) | Bookmarks, Library, Privacy settings, Moderation (moderators), Sign out |
| Reader selection toolbar | Discuss, Save, Add to post (while a draft exists), Copy link, GitHub, Clear |
| Post actions | Unchanged: the row is already full at 390px |
| Post menu | Copy link, Save to library, Add to collection, Move to folder (bookmarked), Accept answer (question author), Mute, Block, Report, or Delete |
| Post snippet | Select lines → Reply, Copy link; gutter markers for line comments |

New outline icons for `components/ui/action-icons.tsx`: add code, thread,
question, accepted (check), folder, library (stack), fork and save snippet.

## Build order

```
2.0 fetch ─┬─ 2.1 several snippets ─┬─ 2.2 threads
           │                        └─ 2.3 line comments
           └─ 2.6 library + notes ── 2.7 fork ── 2.8 collections
2.4 questions (independent; after 2.2 if threads should carry "?")
2.5 bookmark folders (independent)
```

**Sensible first release:**
- first, 2.0, 2.1, 2.3 and 2.4, which deepen the core loop of reading,
  selecting, posting and discussing;
- then 2.6–2.8 for the library;
- 2.2 and 2.5 can go in whenever is convenient.

## Decisions to confirm

These are the defaults this plan assumes. Changing one changes only the
issue it names.

1. **Several snippets can come from different repositories** (2.1). The
   first source's repository is the post's repository for discussion lists
   and fan-out. Alternative: one repository per post.
2. **A thread is published all at once** (2.2), so a failure never leaves
   half a thread. Alternative: publish part by part, with retries.
3. **Snippets are private** (2.6). Others see them only in public
   collections. Alternative: a public flag on each snippet, with its own
   page.
4. **Forks send no notification** (2.7), to keep notifications about
   conversation. They could be added later as a grouped "saved your code"
   notification.
5. **Collections can be reported** (2.8), and new accounts' link-heavy
   collections wait for a moderator, as posts do.
