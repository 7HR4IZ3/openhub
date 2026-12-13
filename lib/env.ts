/**
 * The Convex deployment URL. Next.js inlines `NEXT_PUBLIC_*` values at build
 * time, so this must be set when `next build` runs, not only at runtime.
 */
export function convexUrl(): string {
  const url = process.env.NEXT_PUBLIC_CONVEX_URL;
  if (!url) {
    throw new Error(
      "NEXT_PUBLIC_CONVEX_URL is not set. Locally, add it to .env.local. On Vercel, either set it in the " +
        "project's environment variables or set CONVEX_DEPLOY_KEY so the build deploys Convex and sets it " +
        "(see docs/SETUP.md, Deploying).",
    );
  }
  return url;
}
