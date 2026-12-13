import { defineApp } from "convex/server";
import { v } from "convex/values";
import auth from "@convex-dev/auth/convex.config.js";
import authGithub from "@convex-dev/auth/components/github/convex.config.js";
import migrations from "@convex-dev/migrations/convex.config.js";
import rateLimiter from "@convex-dev/rate-limiter/convex.config.js";
import workpool from "@convex-dev/workpool/convex.config.js";

const app = defineApp({
  env: {
    // GitHub OAuth app. Callback: <CONVEX_SITE_URL>/oauth/github/callback
    AUTH_GITHUB_CLIENT_ID: v.string(),
    AUTH_GITHUB_CLIENT_SECRET: v.string(),
    // Comma-separated frontend origins the sign-in flow may return to.
    SITE_URL: v.optional(v.string()),
    // Optional token for GitHub API calls made while verifying code posts.
    // Public-repo read access only; never a user's token.
    GITHUB_API_TOKEN: v.optional(v.string()),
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

export default app;
