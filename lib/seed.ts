import "server-only";
import { cache } from "react";
import { fetchQuery } from "convex/nextjs";
import type { FunctionArgs, FunctionReference } from "convex/server";
import { convexAuthNextjsAccessToken } from "@/lib/convexAuth";
import { seedKey, type SeedPage, type Seeds } from "@/lib/seed-key";

/** The reader's Convex token, read once per request. */
const viewerToken = cache(async () => {
  try {
    return await convexAuthNextjsAccessToken();
  } catch {
    return null;
  }
});

async function run<Query extends FunctionReference<"query">>(query: Query, args: FunctionArgs<Query>) {
  const token = await viewerToken();
  return fetchQuery(query, args, token ? { token } : {});
}

/**
 * Loads a query on the server as the reader (with their own session, so
 * privacy and blocks apply exactly as in the browser) for a client view's
 * `useSeededQuery`. A failure seeds nothing; the view then loads as before.
 */
export async function seedQuery<Query extends FunctionReference<"query">>(
  query: Query,
  args: FunctionArgs<Query>,
): Promise<Seeds> {
  try {
    return { [seedKey(query, args)]: await run(query, args) };
  } catch {
    return {};
  }
}

/** Loads the first page of a paginated query for `useSeededPaginatedQuery`. */
export async function seedPage<Query extends FunctionReference<"query">>(
  query: Query,
  args: Omit<FunctionArgs<Query>, "paginationOpts">,
  numItems: number,
): Promise<Seeds> {
  try {
    const result = (await run(query, {
      ...args,
      paginationOpts: { numItems, cursor: null },
    } as FunctionArgs<Query>)) as { page: unknown[]; isDone: boolean };
    const seed: SeedPage = { page: result.page, isDone: result.isDone };
    return { [seedKey(query, args, true)]: seed };
  } catch {
    return {};
  }
}
