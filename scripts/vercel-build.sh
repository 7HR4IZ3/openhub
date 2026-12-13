#!/usr/bin/env bash
# Vercel build. With a CONVEX_DEPLOY_KEY, deploy the Convex functions first;
# `convex deploy` then sets NEXT_PUBLIC_CONVEX_URL for the Next.js build.
# Without one, build against the NEXT_PUBLIC_CONVEX_URL set on the project.
set -euo pipefail
if [ -n "${CONVEX_DEPLOY_KEY:-}" ]; then
  exec npx convex deploy --cmd 'npm run build' --cmd-url-env-var-name NEXT_PUBLIC_CONVEX_URL
fi
exec npm run build
