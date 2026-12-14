import { DAY, HOUR, MINUTE, RateLimiter } from "@convex-dev/rate-limiter";
import { ConvexError } from "convex/values";
import { components } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";

/** Accounts younger than this get the stricter limits. */
export const NEW_ACCOUNT_MS = 7 * DAY;

export const rateLimiter = new RateLimiter(components.rateLimiter, {
  post: { kind: "token bucket", rate: 30, period: HOUR },
  postNew: { kind: "token bucket", rate: 10, period: HOUR },
  react: { kind: "token bucket", rate: 300, period: HOUR },
  follow: { kind: "token bucket", rate: 100, period: HOUR },
  followNew: { kind: "token bucket", rate: 30, period: HOUR },
  report: { kind: "fixed window", rate: 20, period: DAY },
  /** Files fetched from GitHub to quote or save code, spent before the fetch. */
  fetch: { kind: "token bucket", rate: 120, period: HOUR },
  fetchNew: { kind: "token bucket", rate: 40, period: HOUR },
  snippet: { kind: "fixed window", rate: 300, period: DAY },
  media: { kind: "fixed window", rate: 40, period: DAY },
  mediaNew: { kind: "fixed window", rate: 10, period: DAY },
  /** View batches (F25): the page sends at most one every 10 seconds, so this leaves room for a few tabs. */
  views: { kind: "token bucket", rate: 20, period: MINUTE, capacity: 20 },
});

/** One action may cover several writes: "react" also covers bookmarks and reposts. */
export type LimitedAction = "post" | "react" | "follow" | "report" | "media" | "fetch" | "snippet";

const STRICTER = { post: "postNew", follow: "followNew", media: "mediaNew", fetch: "fetchNew" } as const;

const MESSAGES: Record<LimitedAction, string> = {
  post: "You're posting quickly.",
  react: "You're doing that a lot.",
  follow: "You're following a lot of people quickly.",
  report: "You've sent a lot of reports today.",
  media: "You've uploaded a lot today.",
  fetch: "You're quoting a lot of code quickly.",
  snippet: "You've saved a lot of snippets today.",
};

export function isNewAccount(user: Doc<"users">, now: number = Date.now()): boolean {
  return now - user._creationTime < NEW_ACCOUNT_MS;
}

/** "in a minute", "in 12 minutes", "in 3 hours". */
export function retryPhrase(ms: number): string {
  const minutes = Math.max(1, Math.ceil(ms / 60_000));
  if (minutes === 1) return "in a minute";
  if (minutes < 60) return `in ${minutes} minutes`;
  const hours = Math.ceil(minutes / 60);
  return hours === 1 ? "in an hour" : `in ${hours} hours`;
}

/** Spends `count` units (default one) of `action` for `user`, or throws a readable error. */
export async function enforceLimit(
  ctx: MutationCtx,
  user: Doc<"users">,
  action: LimitedAction,
  count = 1,
): Promise<void> {
  const name = action in STRICTER && isNewAccount(user) ? STRICTER[action as keyof typeof STRICTER] : action;
  const { ok, retryAfter } = await rateLimiter.limit(ctx, name, { key: user._id, count });
  if (!ok) throw new ConvexError(`${MESSAGES[action]} Try again ${retryPhrase(retryAfter)}.`);
}
