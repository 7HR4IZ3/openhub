import { useMemo, useSyncExternalStore } from "react";

/**
 * The Write page's draft, kept in this browser tab while code is added from
 * the reader or by link. It holds text and coordinates only: the server
 * fetches every excerpt again when the post is published.
 */
export type Draft = {
  body: string;
  /** The Write page's query string: its pinned sources, reply or quote. */
  search: string;
  /** What the draft replies to or quotes, so text isn't restored into another. */
  context: string;
  sourceCount: number;
};

const KEY = "openhub:draft";

function parse(raw: string | null): Draft | null {
  try {
    if (!raw) return null;
    const d = JSON.parse(raw) as Partial<Draft>;
    if (typeof d.body !== "string" || typeof d.search !== "string" || typeof d.context !== "string") return null;
    return { body: d.body, search: d.search, context: d.context, sourceCount: Number(d.sourceCount) || 0 };
  } catch {
    return null;
  }
}

export function readDraft(): Draft | null {
  try {
    return parse(window.sessionStorage.getItem(KEY));
  } catch {
    return null;
  }
}

const noop = () => () => {};

/** The draft in this tab, or null (always null while rendering on the server). */
export function useDraft(): Draft | null {
  const raw = useSyncExternalStore(
    noop,
    () => {
      try {
        return window.sessionStorage.getItem(KEY);
      } catch {
        return null;
      }
    },
    () => null,
  );
  return useMemo(() => parse(raw), [raw]);
}

export function writeDraft(draft: Draft): void {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(draft));
  } catch {
    // Storage can be full or disabled; the draft is a convenience.
  }
}

export function clearDraft(): void {
  try {
    window.sessionStorage.removeItem(KEY);
  } catch {
    // As above.
  }
}
