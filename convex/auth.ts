import { components, internal } from "./_generated/api";
import { env } from "./_generated/server";
import { setupConvexAuth } from "@convex-dev/auth/server";
import { setupGithub } from "@convex-dev/auth/methods/github/server";
import { parseOrigins } from "../lib/source";

const auth = setupConvexAuth({ component: components.auth });
export const { signOut, refreshSession, isAuthenticated } = auth;

export const { startSignInWithGithub, completeSignInWithGithub } = setupGithub(auth, {
  component: components.authGithub,
  // SITE_URL lists the frontend origins sign-in may return to. Entries are
  // normalized, so "https://example.com/" and "example.com" both work.
  allowedRedirectOrigins: parseOrigins(env.SITE_URL ?? "http://localhost:3000"),
}).attachUserCallbacks({
  createUser: internal.users.createUser,
  onSignIn: internal.users.onSignIn,
});
