# OpenHub agent guide

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Product

OpenHub is a social network built around reading code: discover open-source
repositories, read their source, and discuss specific lines. Version 2 is a
clean rewrite focused on one loop: read, select lines, post, discuss. See
`docs/PRODUCT_SPEC.md` for the long-term vision and `docs/ROADMAP.md` for
what is in and out of scope now.

## Engineering rules

- Read `docs/ARCHITECTURE.md` and `docs/DESIGN.md` before changing structure or UI.
- Keep the application buildable after every change: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`.
- Server components by default; client components only for interactive surfaces.
- All GitHub calls go through `lib/github.ts` (Next.js server) or Convex actions. Never call GitHub from the browser, and never send a token to it.
- GitHub is the source of truth for code. A quoted excerpt is always fetched by the server at a full commit SHA, never accepted from the client.
- Only public repositories can be quoted or posted about. Private code must never reach posts, feeds or search.
- Code references are stored by provider, owner, repo, commit SHA, path and line range (`convex/schema.ts`, `vSource`).
- Convex functions use object syntax with argument and return validators, an index for every read path, pagination for growing lists, `null` rather than `undefined`, and `ConvexError` for messages users should see.
- Pure helpers shared by Next.js and Convex live in `lib/source.ts` and must stay runtime-agnostic.
- Use the design tokens in `app/globals.css`. Interface text is Geist Sans, writing is Newsreader, code is Geist Mono.
- Check 390px, 768px and 1440px widths, and light and dark mode, for every user-facing change.
- Do not add another database, realtime service, queue or object store without recording the reason in `docs/DECISIONS.md`.

## Delivery rules

Implement each Linear issue as a vertical slice where possible. Before closing an issue:

1. Update the relevant document.
2. Run typecheck, lint, tests, and production build.
3. Check authorization and private-content behavior.
4. Verify mobile layout.
5. Commit with a focused message.
6. Link the commit or pull request in Linear.

<!-- BEGIN:convex-agent-rules -->

## This is NOT the Convex you know

<!-- prettier-ignore -->
This version of Convex may differ from your training data: APIs, conventions and
recommended components may all have changed. Before writing any Convex code,
read `node_modules/convex/docs/what-to-use-when.md` first, then the relevant
guide in `node_modules/convex/docs/`. They match the installed version.

`node_modules/convex/docs/index.md` lists every page.

`npx convex dev` adds this block back if it's removed, so commit it with your
work.

<!-- To turn this off, run npx convex ai-files disable. -->
<!-- END:convex-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
