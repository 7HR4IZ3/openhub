/// <reference types="vite/client" />
import migrations from "@convex-dev/migrations/test";
import rateLimiter from "@convex-dev/rate-limiter/test";
import shardedCounter from "@convex-dev/sharded-counter/test";
import workpool from "@convex-dev/workpool/test";
import { convexTest } from "convex-test";
import { vi } from "vitest";
import type { Doc, Id } from "@/convex/_generated/dataModel";
import { emptyReactionCounts } from "@/convex/model";
import schema from "@/convex/schema";
import { userSearchText } from "@/lib/source";

const modules = import.meta.glob("../convex/**/*.*s");

export type T = ReturnType<typeof setup>;

/** A test deployment with the app's components mounted as in convex.config.ts. */
export function setup() {
  const t = convexTest(schema, modules);
  rateLimiter.register(t, "rateLimiter");
  migrations.register(t, "migrations");
  workpool.register(t, "fanout");
  workpool.register(t, "notify");
  shardedCounter.register(t, "shardedCounter");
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
      searchText: userSearchText(fields.login ?? `user${n}`, fields.name ?? null),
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

export const SHA = "a".repeat(40);

/**
 * Stubs `fetch` with a fake GitHub: `files` maps `owner/repo/path` (at any
 * commit) to its text, and `privateRepos` lists `owner/repo`s the API calls
 * private, and `meta` gives repositories topics and a language. `changes`
 * maps `owner/repo/head` (a commit) or `owner/repo/base...head` (a compare)
 * to its changed files. Returns the URLs requested, to count fetches.
 */
export function stubGitHub(
  files: Record<string, string>,
  privateRepos: string[] = [],
  meta: Record<string, { topics?: string[]; language?: string | null }> = {},
  changes: Record<string, { filename: string; additions: number; deletions: number; patch?: string }[]> = {},
) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (input: string | URL) => {
    const url = String(input);
    calls.push(url);
    const raw = url.match(/^https:\/\/raw\.githubusercontent\.com\/([^/]+)\/([^/]+)\/[0-9a-f]{40}\/(.+)$/);
    if (raw) {
      const text = files[`${raw[1]}/${raw[2]}/${decodeURIComponent(raw[3]!)}`];
      return text === undefined ? new Response("", { status: 404 }) : new Response(text);
    }
    const change = url.match(/^https:\/\/api\.github\.com\/repos\/([^/]+)\/([^/]+)\/(?:commits|compare)\/(.+)$/);
    if (change) {
      const found = changes[`${change[1]}/${change[2]}/${change[3]}`];
      return found ? Response.json({ files: found }) : new Response("", { status: 404 });
    }
    const api = url.match(/^https:\/\/api\.github\.com\/repos\/([^/]+)\/([^/]+)$/);
    if (api) {
      return Response.json({
        name: api[2],
        owner: { login: api[1] },
        private: privateRepos.includes(`${api[1]}/${api[2]}`),
        license: { spdx_id: "MIT" },
        ...meta[`${api[1]}/${api[2]}`],
      });
    }
    return new Response("", { status: 404 });
  });
  return calls;
}

/** Coordinates of lines in a stubbed file. */
export function ref(path: string, startLine: number, endLine: number, owner = "acme", repo = "lib") {
  return { owner, repo, commitSha: SHA, ref: "main", path, startLine, endLine };
}

export function lines(n: number, prefix = "line"): string {
  return Array.from({ length: n }, (_, i) => `${prefix} ${i + 1}`).join("\n");
}
