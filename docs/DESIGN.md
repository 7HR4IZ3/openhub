# Design

OpenHub should read like a good publication and browse like a good code
editor. The feed is for reading and talking, so it is editorial. The reader is
for concentrating, so it is quiet and dense.

## Principles

- **Words and code first.** No decorative panels, gradients or illustrations.
  Hierarchy comes from type, spacing and thin rules.
- **One accent.** Ink blue is used for links and focus only. Likes use rose.
  Selected code lines use a soft amber highlight with a left edge.
- **Honest states.** Loading shows skeletons. Empty states say what to do next.
  Errors say what happened ("GitHub's rate limit was reached").
- **Everything pinned shows where it came from.** Every excerpt shows its
  repository, path, line range, commit and license, and links back to both the
  reader and GitHub.

## Tokens (`app/globals.css`)

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `bg` | `#faf9f6` | `#151412` | Page (warm paper) |
| `surface` | `#ffffff` | `#1b1a18` | Cards, inputs, menus |
| `sunken` | `#f3f1ec` | `#100f0e` | Hover, inline code, skeletons |
| `ink` / `ink-2` / `ink-3` | `#1f1e1c` / `#57534e` / `#8a857d` | `#ecebe6` / `#b6b1a8` / `#847f78` | Text levels |
| `line` / `line-strong` | `#e8e5df` / `#d6d2ca` | `#2a2825` / `#3a3733` | Rules and borders |
| `accent` | `#1f4fd1` | `#8aa7ff` | Links, focus |
| `like` | `#d0335e` | `#f0608a` | Liked state |
| `mark` | `#fff3c9` | `#3a3218` | Selected lines |

The theme follows the system setting (`prefers-color-scheme`).

## Type

- **Geist Sans** for interface text: navigation, names, metadata, buttons.
- **Newsreader** (serif) for writing: post bodies (18px), comments, page
  titles, README headings.
- **Geist Mono** for code, paths, SHAs and line labels.

## Layout

- **Desktop (≥1280px):** labelled left navigation (244px), a 640px reading
  column, and a 320px right rail with search and new repositories.
- **Tablet (768–1279px):** icon-only navigation. The right rail appears from 1024px.
- **Phone (<768px):** top bar with wordmark and account, bottom tab bar.
  Selection actions float above the tab bar.
- **Reader:** wide shell without the right rail. On directory pages,
  Discussion is a column on the right. On file pages, a folder sidebar sits on
  the left, collapsed into a disclosure on phones.

## Components

Buttons have 6–8px corners and no shadows. Cards use 12px corners and a 1px
`line` border. Menus and the selection toolbar are the only elements with a
soft shadow. Icons are Radix Icons. Touch targets are at least 36px, and 44px
in the mobile navigation.
