"use client";

import { useLayoutEffect, useRef, useState, type ComponentType, type RefObject } from "react";
import type { ReactionCounts, ReactionKind } from "@/convex/schema";
import { BugIcon, BulbIcon, ZapIcon, HeartIcon, SparkleIcon } from "@/components/ui/action-icons";
import { cn, formatCount } from "@/lib/utils";

type Reaction = {
  kind: ReactionKind;
  /** For screen readers and tooltips; never shown as a label. */
  label: string;
  Icon: ComponentType<{ active?: boolean; className?: string }>;
  /** Colour when chosen, and on hover. Written out so Tailwind keeps them. */
  on: string;
  hover: string;
};

/** The reactions offered: love, idea and bug. */
export const REACTIONS: Reaction[] = [
  { kind: "like", label: "Love", Icon: HeartIcon, on: "text-like", hover: "hover:bg-like/10 hover:text-like" },
  { kind: "til", label: "Idea", Icon: BulbIcon, on: "text-til", hover: "hover:bg-til/10 hover:text-til" },
  { kind: "bug", label: "Looks like a bug", Icon: BugIcon, on: "text-bug", hover: "hover:bg-bug/10 hover:text-bug" },
];

/** Reactions no longer offered. Older ones still count and are listed under who reacted. */
const RETIRED: Reaction[] = [
  {
    kind: "clean",
    label: "Clean code",
    Icon: SparkleIcon,
    on: "text-clean",
    hover: "hover:bg-clean/10 hover:text-clean",
  },
  { kind: "wow", label: "Mind-blown", Icon: ZapIcon, on: "text-wow", hover: "hover:bg-wow/10 hover:text-wow" },
];

/**
 * Every button in a post's action rows: 36px tall, and wider with a count.
 * On phones the padding is 4px rather than 8px, so seven buttons with
 * four-character counts ("1.2K") still fit one line of a 390px feed card.
 */
export const ACTION_BUTTON =
  "group flex h-9 items-center justify-center gap-0.5 rounded-full px-1 transition-colors sm:gap-1 sm:px-2";
export const ACTION_ICON = "size-[18px] shrink-0 transition-transform group-active:scale-90";
/** The count beside an action icon. */
export const ACTION_COUNT = "text-[13px] whitespace-nowrap tabular-nums";

export const reactionMeta = (kind: ReactionKind) => [...REACTIONS, ...RETIRED].find((r) => r.kind === kind)!;

/**
 * One button per reaction kind, each with its count. A reader has one
 * reaction per post: choosing another moves it, choosing the same removes it.
 */
export function ReactionButtons({
  reaction,
  counts,
  onReact,
  hideCounts = false,
}: {
  reaction: ReactionKind | null;
  counts: ReactionCounts;
  onReact: (kind: ReactionKind | null) => void;
  /** Icons only, for a row too narrow for every count; each count stays in its label and tooltip. */
  hideCounts?: boolean;
}) {
  return (
    <>
      {REACTIONS.map((r) => {
        const chosen = reaction === r.kind;
        const n = counts[r.kind];
        return (
          <button
            key={r.kind}
            type="button"
            aria-pressed={chosen}
            aria-label={`${r.label}${n > 0 ? `, ${n}` : ""}`}
            title={hideCounts && n > 0 ? `${r.label}, ${formatCount(n)}` : r.label}
            onClick={() => onReact(chosen ? null : r.kind)}
            className={cn(ACTION_BUTTON, r.hover, chosen && r.on)}
          >
            <r.Icon active={chosen} className={ACTION_ICON} />
            {n > 0 && !hideCounts && <span className={ACTION_COUNT}>{formatCount(n)}</span>}
          </button>
        );
      })}
    </>
  );
}

/**
 * Whether an action row is too narrow for its reaction counts. `start` is the
 * row's shrinking left group and `end` its fixed right group. The width the
 * left group needs is measured while the counts show; the counts come back
 * once the row is that wide again, or when any count changes (`key`).
 * ResizeObserver reports before paint, so the overlap is never drawn.
 */
export function useCountsFit(
  row: RefObject<HTMLElement | null>,
  start: RefObject<HTMLElement | null>,
  end: RefObject<HTMLElement | null>,
  key: string,
): boolean {
  const [tight, setTight] = useState(false);
  const [seenKey, setSeenKey] = useState(key);
  if (seenKey !== key) {
    setSeenKey(key);
    setTight(false);
  }
  const need = useRef(0);
  useLayoutEffect(() => {
    const [r, s, e] = [row.current, start.current, end.current];
    if (!r || !s || !e || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (!tight) need.current = s.scrollWidth;
      const room = r.clientWidth - e.offsetWidth - parseFloat(getComputedStyle(r).columnGap || "0");
      setTight(need.current > room + 0.5);
    });
    observer.observe(r);
    observer.observe(e);
    return () => observer.disconnect();
  }, [row, start, end, tight, key]);
  return !tight;
}
