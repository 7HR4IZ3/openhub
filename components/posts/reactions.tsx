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

export const REACTIONS: Reaction[] = [
  { kind: "like", label: "Like", Icon: HeartIcon, on: "text-like", hover: "hover:bg-like/10 hover:text-like" },
  { kind: "til", label: "Learned something", Icon: BulbIcon, on: "text-til", hover: "hover:bg-til/10 hover:text-til" },
  { kind: "bug", label: "Looks like a bug", Icon: BugIcon, on: "text-bug", hover: "hover:bg-bug/10 hover:text-bug" },
  { kind: "clean", label: "Clean code", Icon: SparkleIcon, on: "text-clean", hover: "hover:bg-clean/10 hover:text-clean" },
  { kind: "wow", label: "Mind-blown", Icon: ZapIcon, on: "text-wow", hover: "hover:bg-wow/10 hover:text-wow" },
];

/**
 * Every button in a post's action row. On phones they are 32px wide with no
 * side padding so nine fit across a 390px screen; from 640px, 36px.
 */
export const ACTION_BUTTON =
  "group flex h-9 min-w-8 items-center justify-center gap-0.5 rounded-full px-0.5 transition-colors sm:min-w-9 sm:gap-1 sm:px-1.5";
export const ACTION_ICON = "size-[18px] transition-transform group-active:scale-90";

export const reactionMeta = (kind: ReactionKind) => REACTIONS.find((r) => r.kind === kind)!;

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
            {n > 0 && <span className="text-[13px] tabular-nums">{formatCount(n)}</span>}
          </button>
        );
      })}
    </>
  );
}
