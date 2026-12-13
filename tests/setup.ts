import { afterEach, vi } from "vitest";

/**
 * In tests the identity's subject is the user id itself, so `asUser` can act
 * as anyone without minting a real session in the auth component.
 */
vi.mock("@convex-dev/auth/server", async (importOriginal) => {
  const original = await importOriginal<typeof import("@convex-dev/auth/server")>();
  return {
    ...original,
    getAuthUserId: async (ctx: { auth: { getUserIdentity: () => Promise<{ subject: string } | null> } }) =>
      (await ctx.auth.getUserIdentity())?.subject ?? null,
  };
});

afterEach(() => {
  vi.unstubAllGlobals();
});
