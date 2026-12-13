import { useMemo, useSyncExternalStore } from "react";
import { normalizeOriginal, originalProblem, type OriginalCode } from "@/lib/source";

/**
 * The Write page's draft, kept in this browser tab while code is added from
 * the reader or by link. It holds text and coordinates only: the server
 * fetches every excerpt again when the post is published.
 */
export type Draft = {
  /** Each part's text: one for a post, several for a thread. */
  bodies: string[];
  /** The Write page's query string: each part's pinned sources, and the reply or quote. */
  search: string;
  /** What the draft replies to or quotes, so text isn't restored into another. */
  context: string;
  /** How many excerpts each part has. */
  partSources: number[];
  /** The same draft on the server, once saved there. */
  draftId?: string;
  /** Suggested changes, by `part:index` of the excerpt they replace. Kept in the tab only. */
  proposals?: Record<string, string>;
  /** Set by Write's file picker on its way to the reader, so the reader offers "Add to post". */
  picking?: boolean;
  /** Each part's poll being written, or null: its options' code is in `search`. */
  polls?: (DraftPoll | null)[];
  /** Each part's own code (not from a repository), or null. Kept in the tab only. */
  originals?: (OriginalCode | null)[];
};

function parseOriginal(o: unknown): OriginalCode | null {
  const x = o as Partial<OriginalCode> | null;
  if (!x || typeof x.code !== "string" || typeof x.language !== "string") return null;
  const original = normalizeOriginal({
    title: typeof x.title === "string" ? x.title : null,
    language: x.language,
    code: x.code,
  });
  return originalProblem(original) ? null : original;
}

type DraftPoll = { options: string[]; duration: number };

function parsePoll(p: unknown): DraftPoll | null {
  const poll = p as Partial<DraftPoll> | null;
  return poll &&
    Array.isArray(poll.options) &&
    poll.options.every((o) => typeof o === "string") &&
    typeof poll.duration === "number"
    ? { options: poll.options, duration: poll.duration }
    : null;
}

const KEY = "openhub:draft";

function parse(raw: string | null): Draft | null {
  try {
    if (!raw) return null;
    const d = JSON.parse(raw) as Partial<Draft>;
    if (!Array.isArray(d.bodies) || !d.bodies.every((b) => typeof b === "string")) return null;
    if (typeof d.search !== "string" || typeof d.context !== "string") return null;
    const partSources = Array.isArray(d.partSources) ? d.partSources.map((n) => Number(n) || 0) : [];
    const draftId = typeof d.draftId === "string" ? d.draftId : undefined;
    const proposals =
      d.proposals && typeof d.proposals === "object"
        ? Object.fromEntries(Object.entries(d.proposals).filter(([, v]) => typeof v === "string"))
        : undefined;
    // Drafts saved before threads had polls hold the one post's poll as `poll`.
    const legacy = (d as { poll?: unknown }).poll;
    const polls = Array.isArray(d.polls) ? d.polls.map(parsePoll) : legacy ? [parsePoll(legacy)] : undefined;
    return {
      bodies: d.bodies,
      search: d.search,
      context: d.context,
      partSources,
      draftId,
      proposals,
      picking: d.picking === true,
      polls,
      originals: Array.isArray(d.originals) ? d.originals.map(parseOriginal) : undefined,
    };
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
