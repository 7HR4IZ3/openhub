"use client";

import {
  usePaginatedQuery,
  useQuery,
  type OptionalRestArgsOrSkip,
  type PaginatedQueryArgs,
  type PaginatedQueryItem,
  type PaginatedQueryReference,
  type UsePaginatedQueryReturnType,
} from "convex/react";
import type { FunctionArgs, FunctionReference, FunctionReturnType } from "convex/server";
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { seedKey, type SeedPage, type Seeds } from "@/lib/seed-key";

const SeedContext = createContext<Seeds>({});

/** Makes data the server loaded (`<Seeded>`) available to the views below. */
export function SeedProvider({ seeds, children }: { seeds: Seeds; children: ReactNode }) {
  const parent = useContext(SeedContext);
  const value = useMemo(() => ({ ...parent, ...seeds }), [parent, seeds]);
  return <SeedContext.Provider value={value}>{children}</SeedContext.Provider>;
}

/**
 * `useQuery`, answered by the server's seed until the live result arrives,
 * so server-rendered HTML already shows the data and hydration matches it.
 */
export function useSeededQuery<Query extends FunctionReference<"query">>(
  query: Query,
  args: FunctionArgs<Query> | "skip",
): FunctionReturnType<Query> | undefined {
  const seeds = useContext(SeedContext);
  const live = useQuery(query, ...([args] as OptionalRestArgsOrSkip<Query>));
  if (live !== undefined || args === "skip") return live;
  const key = seedKey(query, args);
  return key in seeds ? (seeds[key] as FunctionReturnType<Query>) : undefined;
}

/** `usePaginatedQuery`, showing the server's first page until the live one loads. */
export function useSeededPaginatedQuery<Query extends PaginatedQueryReference>(
  query: Query,
  args: PaginatedQueryArgs<Query> | "skip",
  options: { initialNumItems: number },
): UsePaginatedQueryReturnType<Query> {
  const seeds = useContext(SeedContext);
  const live = usePaginatedQuery(query, args, options);
  if (live.status !== "LoadingFirstPage" || args === "skip") return live;
  const seed = seeds[seedKey(query, args as Record<string, unknown>, true)] as SeedPage | undefined;
  if (!seed) return live;
  const results = seed.page as PaginatedQueryItem<Query>[];
  return seed.isDone
    ? { results, status: "Exhausted", isLoading: false, loadMore: () => {} }
    : { results, status: "CanLoadMore", isLoading: false, loadMore: live.loadMore };
}
