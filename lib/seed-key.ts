import { getFunctionName, type FunctionReference } from "convex/server";

/** Data a server page loaded for the client views under it, by `seedKey`. */
export type Seeds = Record<string, unknown>;

/** The first page of a paginated query, as a seed. */
export type SeedPage = { page: unknown[]; isDone: boolean };

function stable(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((k) => [k, stable((value as Record<string, unknown>)[k])]),
    );
  }
  return value;
}

/**
 * Names a query call so the server's result can be found by the same call
 * in the browser: the function's name and its arguments, keys sorted.
 * Paginated queries leave out `paginationOpts` and add `#page`.
 */
export function seedKey(query: FunctionReference<"query">, args: Record<string, unknown>, page = false): string {
  return `${getFunctionName(query)}:${JSON.stringify(stable(args))}${page ? "#page" : ""}`;
}

/** Page sizes shared by server seeds and the client lists they fill. */
export const POST_LIST_PAGE = 15;
export const REPLIES_PAGE = 30;
export const FOR_YOU_STEP = 20;
