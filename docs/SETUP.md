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
| `GITHUB_API_URL` | no | Override the API base, for GitHub Enterprise or a local fixture server |

**Convex** (`npx convex env set NAME value`):

| Name | Required | Purpose |
| --- | --- | --- |
| `AUTH_GITHUB_CLIENT_ID` | yes | GitHub OAuth app client ID |
| `AUTH_GITHUB_CLIENT_SECRET` | yes | GitHub OAuth app secret |
| `SITE_URL` | yes in production | Comma-separated origins sign-in may return to, for example `https://openhub.example,http://localhost:3000` |
| `GITHUB_API_TOKEN` | recommended | Same kind of token, used when verifying quoted code |

### GitHub OAuth app

1. Create an OAuth app at GitHub → Settings → Developer settings → OAuth Apps.
2. **Authorization callback URL:** `<CONVEX_SITE_URL>/oauth/github/callback`.
   Find the site URL with `npx convex env get CONVEX_SITE_URL`. It ends in
   `.convex.site`.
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

1. `npx convex deploy` to the production deployment, and set its environment variables.
2. On Vercel, set `NEXT_PUBLIC_CONVEX_URL` and `GITHUB_API_TOKEN`.
   Optionally set the build command to `npx convex deploy --cmd 'npm run build'`
   with a `CONVEX_DEPLOY_KEY`.
3. Add the production origin to the Convex `SITE_URL`.
