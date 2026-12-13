import { setupConvexAuthServer } from "@convex-dev/auth/ssr";
import { api } from "@/convex/_generated/api";
import { convexUrl } from "@/lib/env";

// Route handlers under app/auth/ mount these. Only functions listed in
// `signIn` can create a session through the proxy.
export const auth = setupConvexAuthServer({
  convexUrl: convexUrl(),
  refreshSession: api.auth.refreshSession,
  signOut: api.auth.signOut,
  signIn: [api.auth.completeSignInWithGithub],
  cookieOptions: { secure: process.env.NODE_ENV === "production" },
});
