"use client";

import type { ComponentType } from "react";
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
 * Every button in a post's action rows: at least 36px, and wider with a
 * count. The rows have room, so nothing is squeezed.
 */
export const ACTION_BUTTON =
  "group flex h-9 min-w-9 items-center justify-center gap-1 rounded-full px-1.5 transition-colors";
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
}: {
  reaction: ReactionKind | null;
  counts: ReactionCounts;
  onReact: (kind: ReactionKind | null) => void;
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
            title={r.label}
            onClick={() => onReact(chosen ? null : r.kind)}
            className={cn(ACTION_BUTTON, r.hover, chosen && r.on)}
          >
            <r.Icon active={chosen} className={ACTION_ICON} />
            {n > 0 && <span className={ACTION_COUNT}>{formatCount(n)}</span>}
          </button>
        );
      })}
    </>
  );
}
