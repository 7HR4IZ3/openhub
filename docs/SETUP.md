# Setup

Requirements: Node.js 22 or newer and npm.

## Local development

```bash
npm install
npx convex dev          # first run creates a dev deployment and writes .env.local
npm run dev             # in a second terminal, http://localhost:3000
```

`npx convex dev` writes `CONVEX_URL` to `.env.local`. Next.js needs it as
`NEXT_PUBLIC_CONVEX_URL`, so add that line with the same value.

### Environment variables

**Next.js** (`.env.local` locally, the Vercel project in production):

| Name | Required | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_CONVEX_URL` | yes | Convex deployment URL |
| `GITHUB_API_TOKEN` | recommended | Server token for public GitHub reads. Without it the reader gets 60 GitHub API requests an hour per server IP. Use a fine-grained token with no repository permissions. |
| `NEXT_PUBLIC_SITE_URL` | no | The public origin, for share images, canonical links and the sitemap. Defaults to Vercel's production domain, then `http://localhost:3000`. Set it with a custom domain. |
| `GITHUB_API_URL` | no | Override the API base, for GitHub Enterprise or a local fixture server |
| `OPENHUB_SERVER_SECRET` | with `GITHUB_TOKEN_KEY` | The same value as in Convex. Lets this server ask Convex for the signed-in person's own GitHub token. Never prefix it with `NEXT_PUBLIC_`. |

**Convex** (`npx convex env set NAME value`):

| Name | Required | Purpose |
| --- | --- | --- |
| `AUTH_GITHUB_CLIENT_ID` | yes | GitHub OAuth app client ID |
| `AUTH_GITHUB_CLIENT_SECRET` | yes | GitHub OAuth app secret |
| `SITE_URL` | yes in production | Comma-separated origins sign-in may return to, for example `https://openhub.example,http://localhost:3000` |
| `GITHUB_API_TOKEN` | recommended | Same kind of token, used when verifying quoted code |
| `GITHUB_TOKEN_KEY` | no | Any long random string. Turns on people's own GitHub tokens (see DECISIONS) and encrypts them. Changing it forgets every kept token; people reconnect at their next sign-in. Needs the OAuth app's callback URL changed (below). |
| `OPENHUB_SERVER_SECRET` | with `GITHUB_TOKEN_KEY` | A second long random string, also set on the Next.js server |

### GitHub OAuth app

1. Create an OAuth app at GitHub → Settings → Developer settings → OAuth Apps.
2. **Authorization callback URL:** `<CONVEX_SITE_URL>/oauth/github/callback`.
   Find the site URL with `npx convex env get CONVEX_SITE_URL`. It ends in
   `.convex.site`. With `GITHUB_TOKEN_KEY` set, use `<CONVEX_SITE_URL>/oauth`
   instead: GitHub accepts any callback under it, and both sign-in
   (`/oauth/github/callback`) and connecting a token (`/oauth/connect/github`)
   are.
3. Set the client ID and secret on the Convex deployment as shown above.

Each Convex deployment (dev and prod) has its own site URL, so use one OAuth
app per deployment.

## Checks

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

CI (`.github/workflows/verify.yml`) runs the same four on every push and pull request.

## Deploying

`NEXT_PUBLIC_CONVEX_URL` must be set when `next build` runs, because Next.js
inlines it. A build without it stops with an error that says so.

`vercel.json` sets the build command to `scripts/vercel-build.sh`. With a
`CONVEX_DEPLOY_KEY` in the environment, it runs
`npx convex deploy --cmd 'npm run build'`, which pushes the Convex functions
and sets `NEXT_PUBLIC_CONVEX_URL` for the build. Without a key, it runs a
plain `npm run build` against the `NEXT_PUBLIC_CONVEX_URL` set on the project.

1. Create a Convex project (`npx convex dev` while signed in) and open its
   production deployment on the Convex dashboard. Set its environment
   variables (`AUTH_GITHUB_CLIENT_ID`, `AUTH_GITHUB_CLIENT_SECRET`,
   `SITE_URL`, `GITHUB_API_TOKEN`) and register a GitHub OAuth app for its site URL.
2. On the production deployment's settings, generate a **Production deploy key**
   with the `deployment:deploy` permission. In Vercel → Settings → Environment
   Variables, add it as `CONVEX_DEPLOY_KEY` for **Production** only.
3. For branch previews, generate a **Preview deploy key** on the Convex
   project settings and add it as `CONVEX_DEPLOY_KEY` for **Preview** only.
   Each preview then gets its own Convex backend. Set default environment
   variables for preview deployments on the Convex dashboard so sign-in works there.
   Alternatively, set `NEXT_PUBLIC_CONVEX_URL` for Preview to an existing
   deployment's URL and skip the key.
4. Add `GITHUB_API_TOKEN` to the Vercel project.
5. Add the production origin (and preview origins, if you sign in on previews)
   to the Convex `SITE_URL`.
6. Optionally set `ADMIN_GITHUB_LOGINS` on the Convex deployment: GitHub
   logins, separated by commas, that become admins when they sign in.
7. In Vercel → Analytics, enable **Web Analytics**. The root layout renders
   `<Analytics />` from `@vercel/analytics/next`; until it is enabled, or
   outside Vercel, the script sends nothing. In development it only logs to
   the browser console.

### Data migrations

Schema changes that touch existing rows ship with a migration in
`convex/migrations.ts` (the `@convex-dev/migrations` component). After a
deploy that adds one, start them on production:

```sh
npx convex run migrations:runAll --prod
```

or run `migrations:runAll` from the deployment's Functions page on the Convex
dashboard. Finished migrations are skipped, so running it again is safe.
Check progress with `npx convex run --component migrations lib:getStatus --prod`
or in the dashboard's Data page for the `migrations` component.

The v3 migrations (December 2026) move each post's `source` into `sources`,
turn comments into reply posts and likes into `like` reactions, and give
every user an explicit role. Until they finish, posts read in either shape,
but replies that were comments don't appear yet. After they finish in
production, a follow-up change makes the v3 fields required and drops the
`likes` and `comments` tables.
