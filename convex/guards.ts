import { getAuthUserId } from "@convex-dev/auth/server";
import { ConvexError } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import type { QueryCtx } from "./_generated/server";
import type { Role } from "./schema";

const RANK: Record<Role, number> = { user: 0, moderator: 1, admin: 2 };

export function roleOf(user: Doc<"users">): Role {
  return user.role ?? "user";
}

export function hasRole(user: Doc<"users">, role: Role): boolean {
  return RANK[roleOf(user)] >= RANK[role];
}

/** The signed-in user, or a "Sign in to …" error. Suspended users pass. */
export async function requireUser(ctx: QueryCtx, toDo: string): Promise<Doc<"users">> {
  const userId = await getAuthUserId(ctx);
  const user = userId === null ? null : await ctx.db.get(userId);
  if (user === null) throw new ConvexError(`Sign in to ${toDo}.`);
  return user;
}

export const SUSPENDED_MESSAGE =
  "Your account is suspended. You can still read, but you can't post, react or follow.";

/** Rejects suspended accounts. Every write that adds content calls this. */
export function assertActive(user: Doc<"users">): void {
  if (user.suspendedAt) throw new ConvexError(SUSPENDED_MESSAGE);
}

/** The signed-in, non-suspended user who is about to write. */
export async function requireWriter(ctx: QueryCtx, toDo: string): Promise<Doc<"users">> {
  const user = await requireUser(ctx, toDo);
  assertActive(user);
  return user;
}

/** An active user by id, for internal mutations called from actions. */
export async function requireWriterById(ctx: QueryCtx, userId: Id<"users">): Promise<Doc<"users">> {
  const user = await ctx.db.get(userId);
  if (user === null) throw new ConvexError("Sign in to post.");
  assertActive(user);
  return user;
}

/** The signed-in user if they hold at least `role`. */
export async function requireRole(ctx: QueryCtx, role: Role): Promise<Doc<"users">> {
  const user = await requireUser(ctx, "continue");
  if (!hasRole(user, role)) throw new ConvexError("You don't have access to this.");
  return user;
}

/** Parses `ADMIN_GITHUB_LOGINS`: logins separated by commas or spaces, case-insensitive. */
export function parseLogins(value: string | undefined): Set<string> {
  return new Set(
    (value ?? "")
      .split(/[\s,]+/)
      .map((s) => s.trim().replace(/^@/, "").toLowerCase())
      .filter((s) => s.length > 0),
  );
}
