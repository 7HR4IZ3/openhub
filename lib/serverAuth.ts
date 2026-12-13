import { setupConvexAuthServer } from "@convex-dev/auth/ssr";
import { api } from "@/convex/_generated/api";

// Route handlers under app/auth/ mount these. Only functions listed in
// `signIn` can create a session through the proxy.
export const auth = setupConvexAuthServer({
  convexUrl: process.env.NEXT_PUBLIC_CONVEX_URL!,
  refreshSession: api.auth.refreshSession,
  signOut: api.auth.signOut,
  signIn: [api.auth.completeSignInWithGithub],
  cookieOptions: { secure: process.env.NODE_ENV === "production" },
});
