/*
 * View counts for authors (F25). A post card counts as seen once it has been
 * at least half on screen for a second, once per tab session; the page sends
 * what it saw in batches. Shared by the browser, the route and Convex.
 */

/** How much of a card must be on screen, and for how long. */
export const VIEW_THRESHOLD = 0.5;
export const VIEW_VISIBLE_MS = 1000;
/** Posts per batch, and the shortest gap between batches. */
export const MAX_VIEW_BATCH = 50;
export const VIEW_FLUSH_MS = 10_000;
/** Posts remembered as seen in this tab, so a revisit doesn't count again. */
export const MAX_SEEN = 2000;

/** The ids a batch may carry: distinct, well-formed, at most `MAX_VIEW_BATCH`. */
export function viewBatch(ids: unknown): string[] {
  if (!Array.isArray(ids)) return [];
  const out = new Set<string>();
  for (const id of ids) {
    if (typeof id === "string" && /^[a-z0-9]{10,64}$/.test(id)) out.add(id);
    if (out.size === MAX_VIEW_BATCH) break;
  }
  return [...out];
}
