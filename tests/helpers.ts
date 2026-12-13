/// <reference types="vite/client" />
import migrations from "@convex-dev/migrations/test";
import rateLimiter from "@convex-dev/rate-limiter/test";
import workpool from "@convex-dev/workpool/test";
import { convexTest } from "convex-test";
import { vi } from "vitest";
import type { Doc, Id } from "@/convex/_generated/dataModel";
import { emptyReactionCounts } from "@/convex/model";
import schema from "@/convex/schema";

const modules = import.meta.glob("../convex/**/*.*s");

export type T = ReturnType<typeof setup>;

/** A test deployment with the app's components mounted as in convex.config.ts. */
export function setup() {
  const t = convexTest(schema, modules);
  rateLimiter.register(t, "rateLimiter");
  migrations.register(t, "migrations");
  workpool.register(t, "fanout");
  workpool.register(t, "notify");
  return t;
}

let nextGithubId = 1;

export async function makeUser(
  t: T,
  fields: Partial<Pick<Doc<"users">, "login" | "name" | "role" | "suspendedAt">> = {},
): Promise<Id<"users">> {
  const n = nextGithubId++;
  return await t.run((ctx) =>
    ctx.db.insert("users", {
      githubId: String(n),
      login: fields.login ?? `user${n}`,
      name: fields.name ?? null,
      avatarUrl: null,
      loginLower: (fields.login ?? `user${n}`).toLowerCase(),
      role: fields.role ?? "user",
      suspendedAt: fields.suspendedAt ?? null,
    }),
  );
}

/** Calls functions as `userId`. */
export function asUser(t: T, userId: Id<"users">) {
  return t.withIdentity({ subject: userId });
}

export async function makePost(
  t: T,
  authorId: Id<"users">,
  fields: Partial<Omit<Doc<"posts">, "_id" | "_creationTime" | "authorId">> = {},
): Promise<Id<"posts">> {
  return await t.run((ctx) =>
    ctx.db.insert("posts", {
      authorId,
      body: "A post",
      repoKey: null,
      isReply: false,
      replyToId: null,
      rootId: null,
      quoteOfId: null,
      sources: [],
      reactionCounts: emptyReactionCounts(),
      reactionTotal: 0,
      replyCount: 0,
      repostCount: 0,
      quoteCount: 0,
      bookmarkCount: 0,
      removedAt: null,
      removedReason: null,
      ...fields,
    }),
  );
}

export async function getPost(t: T, postId: Id<"posts">) {
  return await t.run((ctx) => ctx.db.get(postId));
}

/** Runs scheduled functions (and the workpools they start) until none are left. */
export async function drain(t: T) {
  await t.finishAllScheduledFunctions(vi.runAllTimers);
}

export const page = { numItems: 50, cursor: null };
