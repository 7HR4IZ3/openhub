# Plan: tagging people (F54)

Proposed December 2026, on the owner's request: "allow tagging in places on
the website (in reply use people involved in the thread for top context)".
The owner took the recommended answers: members only, no prefilled
replies, and 7.1 and 7.2 now. Both are built; 7.3 waits.

F17 already makes `@login` work once it is typed: the posts trigger
notifies up to ten people a post mentions (`extractMentions`,
`notifyMentions` in `convex/triggers.ts`), an edit notifies only people
newly mentioned, blocks and mutes stop it (`notify`), and `PostBody` links
`@login` to `/u/<login>`. What is missing is **tagging**: nothing helps you
find the right login while you write, so you have to know it and spell it
exactly. Mentions also work only in posts. A public collection's or tour's
description and notes already show `@login` as a link, but nobody is
notified.

**In:** typing `@` in a writing field suggests people and inserts their
login. In a reply, the people already in that conversation come first. This
covers every post field (the home composer, the reply and line-comment
composer, each part of Write, and Edit), then public collection and tour
text, which also starts notifying.

**Out:**

- Suggesting GitHub accounts that aren't on OpenHub. They can't be
  notified, and `/u/<login>` has no page for them (question 1).
- Tagging in private text: snippet notes and private collections.
- Profile bios, which stay plain text.
- Notifying more than ten people per post (the limit stays).
- A setting for who may mention you. Blocks and mutes already cover it.

## Decisions

1. **Suggestions come from the server, from ids, never from a list the
   browser sends.**
   - The composer sends what it is writing about: the post it replies to,
     the post it quotes, or the collection.
   - The query works out the people from that id, so it can't be used to
     learn who is in a thread you can't see.
   - Everything it reads goes through the same visibility rules as the
     thread itself (`toVisibleViews`, `blockedPair`).
2. **"In this conversation" comes first in a reply.** In order:
   - the author of the post being replied to;
   - the thread's first author (the root post);
   - the author of a quoted post;
   - people the parent post mentions who are on OpenHub;
   - then everyone who replied in the thread, most recent first. This reads
     the 100 newest replies on `posts.by_root`.

   Replies that are held or removed don't count, and neither do blocked
   pairs (either way), suspended accounts or you. Line comments are
   replies, so the same people come first there.

3. **Then people you follow, then everyone else.**
   - With text after `@`: thread people whose login or name starts with it
     come first. Then up to 20 matches from the existing `users.search_text`
     search index, which matches the last word by prefix, with people you
     follow moved first (one `follows.by_pair` read each). At most 8 rows
     in all.
   - With nothing after `@`: the thread people, or, outside a reply, the 8
     people you followed most recently (`follows.by_follower`, newest
     first).
   - Each read is a few indexed lookups, never a scan of the whole follow
     list. That matters because the query runs as you type, about 150 ms
     after the last key.
4. **One picker for every field.**
   - A `useMentionPicker` hook works with any `<textarea>`. It finds the
     `@word` at the caret with the same rule as `extractMentions`, so a
     login inside backticks or a code fence is never offered.
   - The keys: ↑ and ↓ move, Enter or Tab inserts `@login ` and puts the
     caret after it, Escape closes the list only (not the dialog around
     it), and a space closes it. ⌘/Ctrl+Enter still posts.
   - The textarea gets the combobox ARIA attributes, as `SuggestInput`
     already does for single-line fields.
5. **Collections and tours notify like posts, but only while public.**
   - Saving a public description or item note notifies people it mentions
     for the first time, using the same before-and-after comparison as a
     post edit.
   - Making a private collection public counts its existing text as new.
   - The notification is the existing `mention` kind, with a new optional
     `collectionId` instead of a post (no migration).
   - It reads "mentioned you in <name>". It disappears from the list if the
     collection goes private or is deleted, as a removed post's
     notification does.

## Slices

### 7.1 Tagging in posts — M

- **Helpers.** Pure helpers in `lib/post-text.ts`, which is
  runtime-agnostic and already holds the mention regex:
  - `mentionAt(text, caret)` returns `{ start, query }` or null, and is
    null inside code;
  - `insertMention(text, at, login)` returns `{ text, caret }`;
  - `orderMentionCandidates` merges the thread, following and search
    groups: no duplicates, a prefix match on login or name, at most 8.
- **Query.** In a new `convex/mentions.ts`: `suggest({ q, replyToId,
quoteOfId })` returns `{ login, name, avatarUrl, group: "thread" |
"following" | "other" }[]`. It has argument and return validators and
  reads only by index. A signed-out viewer gets an empty list. Add it to
  `api.d.ts` by hand.
- **Picker.** In `components/posts/mention-picker.tsx`:
  - The list is placed at the caret, measured with a hidden copy of the
    textarea. It opens above the line when there isn't room below, and on
    phones it is as wide as the field.
  - Rows have a 32px avatar, the name in semibold and `@login` in ink-3,
    with the maintainer shield (`RoleBadge`) when the reply is about that
    person's repository.
  - Small ink-3 headings split the groups: "In this conversation",
    "Following", "People".
- **Where it goes.** The picker goes into `PostComposer`, which covers both
  the home and reply composers, into each part of Write, and into
  `EditPost`.
- **Limit hint.** Past ten different mentions, a quiet line under the field
  says "Only the first 10 people tagged are notified".
- **Tests.**
  - The helpers: caret positions, code spans, inserting at the start, the
    middle and the end, hyphenated logins.
  - The query, with convex-test: the order of thread people; held or
    removed replies, blocks in either direction, suspended accounts and
    yourself left out; people you follow first; the cap of 8; a reply to a
    post you can't see returns no thread people.

**As built:** `convex/mentions.ts` (`suggest`) and `lib/mentions.ts`
(`mentionAt`, `insertMention`, `cleanMentionQuery`, `matchesMention`,
`tagsTooMany`). The picker (`components/posts/mention-picker.tsx`,
`useMentionPicker`) keeps the last answer while the next loads, narrowed
to what is typed, so the list doesn't flicker. It renders in a portal: in
the page, or inside the `<dialog>` it sits in, so a modal doesn't hide it.
On screens under 640px it is as wide as the field; elsewhere it is 288px
wide at the `@`. It opens above the line when less than 240px is left
below. A quoted post's people are its author and the people it names. In
Edit, the context is the edited post's parent or quote.

### 7.2 Tagging in collections and tours — S

- **Picker.** Add the picker to the collection dialog's description and to
  item-note editing. In a collection, the conversation is the people whose
  posts it holds. In a tour, it is also the repository's maintainers who
  are on OpenHub (`repoRoles`, F47).
- **Notifications.** The collection mutations notify on save (decision 5),
  using `notify` so blocks and mutes apply. Add an optional `collectionId`
  to `notifications` and `NotifyInput`. The notifications view shows
  "mentioned you in <name>" and links to the collection.
- **Tests:**
  - a public save notifies;
  - a private save doesn't;
  - going public notifies;
  - an edit notifies only new names;
  - a blocked person isn't notified;
  - the notification disappears when the collection goes private.

**As built:** a collection's text is its description plus every item's
note. `notifyCollectionMentions` (`convex/collections.ts`) runs on
`create`, `edit`, `setItemNote` and a tour's `insertStep`, after the hold
check, so a held collection notifies nobody. A moderator releasing a held
collection doesn't notify either. The picker turns off while the dialog's
Public box is unchecked, and the first group reads "In this collection".

### 7.3 Topic suggestions (optional) — S

`#` suggests topics with the same picker: topics you follow first, then
the most-used topics that start with what you typed. This follows from 7.1
at little cost, but it is not part of the request.

## Order and size

7.1 first; it is most of the value and every other slice reuses it. 7.2
after it, then 7.3 if wanted. About a week of slices in all.

## Open questions for the owner (answered)

Answered December 2026: the recommended answer to each.

1. **People not on OpenHub:**
   - Members only (recommended): only members can be notified, and
     `/u/<login>` has no page for anyone else.
   - Or also GitHub accounts, which would need `@login` to link to their
     GitHub owner page instead.
2. **Prefilling replies:**
   - Suggestions only (recommended).
   - Or start a reply with `@author @other-person` as X does. Prefilling
     tends to add notifications nobody asked for.
3. **Which slices:** 7.2 collections and tours, and 7.3 topics.
   Recommended: 7.1 and 7.2, with 7.3 later.
