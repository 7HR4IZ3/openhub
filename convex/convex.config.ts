import { defineApp } from "convex/server";
import { v } from "convex/values";
import auth from "@convex-dev/auth/convex.config.js";
import authGithub from "@convex-dev/auth/components/github/convex.config.js";
import migrations from "@convex-dev/migrations/convex.config.js";
import rateLimiter from "@convex-dev/rate-limiter/convex.config.js";
import shardedCounter from "@convex-dev/sharded-counter/convex.config.js";
import workpool from "@convex-dev/workpool/convex.config.js";

const app = defineApp({
  env: {
    // GitHub OAuth app. Callback: <CONVEX_SITE_URL>/oauth/github/callback, or
    // <CONVEX_SITE_URL>/oauth once GITHUB_TOKEN_KEY is set.
    AUTH_GITHUB_CLIENT_ID: v.string(),
    AUTH_GITHUB_CLIENT_SECRET: v.string(),
    // Comma-separated frontend origins the sign-in flow may return to.
    SITE_URL: v.optional(v.string()),
    // Optional token for GitHub API calls made while verifying code posts,
    // when the person has no token of their own. Public-repo read access only.
    GITHUB_API_TOKEN: v.optional(v.string()),
    // Turns on people's own GitHub tokens (`convex/githubTokens.ts`): any long
    // random string, used to encrypt them. Needs the OAuth app's callback URL
    // to be <CONVEX_SITE_URL>/oauth so both callbacks are under it.
    GITHUB_TOKEN_KEY: v.optional(v.string()),
    // Shared with the Next.js server (same name there), which uses it to ask
    // for the signed-in person's token. Never sent to a browser.
    OPENHUB_SERVER_SECRET: v.optional(v.string()),
    // Comma-separated GitHub logins made admins when they sign in.
    ADMIN_GITHUB_LOGINS: v.optional(v.string()),
  },
});

app.use(auth);
app.use(authGithub, {
  httpPrefix: "/oauth/github",
  env: {
    CLIENT_ID: app.env.AUTH_GITHUB_CLIENT_ID,
    CLIENT_SECRET: app.env.AUTH_GITHUB_CLIENT_SECRET,
  },
});

app.use(rateLimiter);
app.use(migrations);
// Feed fan-out and notification delivery run as bounded background jobs.
app.use(workpool, { name: "fanout" });
app.use(workpool, { name: "notify" });
// Post views for their authors (F25): one hot number per post, sharded so busy posts don't conflict.
app.use(shardedCounter);

export default app;
