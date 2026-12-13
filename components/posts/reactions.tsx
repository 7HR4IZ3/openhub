"use client";

import * as Menu from "@radix-ui/react-dropdown-menu";
import { ChevronDownIcon, HeartFilledIcon, HeartIcon } from "@radix-ui/react-icons";
import { useRef, useState } from "react";
import type { ReactionCounts, ReactionKind } from "@/convex/schema";
import { cn, formatCount } from "@/lib/utils";

export const REACTIONS: { kind: ReactionKind; label: string; emoji: string }[] = [
  { kind: "like", label: "Like", emoji: "❤️" },
  { kind: "til", label: "TIL", emoji: "💡" },
  { kind: "bug", label: "Bug?", emoji: "🐛" },
  { kind: "clean", label: "Clean", emoji: "✨" },
  { kind: "wow", label: "Mind-blown", emoji: "🤯" },
];

export const reactionMeta = (kind: ReactionKind) => REACTIONS.find((r) => r.kind === kind)!;

/** The two most used kinds, when any of them isn't a plain like. */
export function topKinds(counts: ReactionCounts): ReactionKind[] {
  const used = REACTIONS.filter((r) => counts[r.kind] > 0).sort((a, b) => counts[b.kind] - counts[a.kind]);
  if (used.length === 0 || (used.length === 1 && used[0]!.kind === "like")) return [];
  return used.slice(0, 2).map((r) => r.kind);
}

const HOLD_MS = 450;
const HOVER_MS = 500;

/**
 * A tap likes or removes your reaction. Long-press (touch), hovering
 * (mouse), or the arrow opens the picker, which works by keyboard.
 */
export function ReactionButton({
  reaction,
  total,
  counts,
  onReact,
}: {
  reaction: ReactionKind | null;
  total: number;
  counts: ReactionCounts;
  onReact: (kind: ReactionKind | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const held = useRef(false);
  const clear = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  const reacted = reaction !== null;
  const top = topKinds(counts);

  return (
    <Menu.Root open={open} onOpenChange={setOpen} modal={false}>
      <div
        className="flex items-center"
        onPointerEnter={(e) => {
          if (e.pointerType !== "mouse") return;
          clear();
          timer.current = setTimeout(() => setOpen(true), HOVER_MS);
        }}
        onPointerLeave={clear}
      >
        <button
          type="button"
          aria-pressed={reacted}
          aria-label={reacted ? `Remove reaction (${reactionMeta(reaction).label})` : "Like"}
          onPointerDown={(e) => {
            if (e.pointerType !== "touch") return;
            held.current = false;
            clear();
            timer.current = setTimeout(() => {
              held.current = true;
              setOpen(true);
            }, HOLD_MS);
          }}
          onPointerUp={clear}
          onPointerCancel={clear}
          onContextMenu={(e) => {
            // Long-press on phones would otherwise open the system menu.
            if (held.current) e.preventDefault();
          }}
          onClick={() => {
            clear();
            if (held.current) {
              held.current = false;
              return;
            }
            onReact(reacted ? null : "like");
          }}
          className={cn(
            "flex h-9 items-center gap-1.5 rounded-l-full py-0 pr-1 pl-2 select-none hover:bg-like/10 hover:text-like [-webkit-touch-callout:none]",
            reacted && "text-like",
          )}
        >
          {reaction && reaction !== "like" ? (
            <span className="text-[15px] leading-none" aria-hidden>
              {reactionMeta(reaction).emoji}
            </span>
          ) : reacted ? (
            <HeartFilledIcon />
          ) : (
            <HeartIcon />
          )}
          {top.length > 0 && (
            <span className="flex gap-px text-[11px] leading-none" aria-hidden>
              {top.map((k) => (
                <span key={k}>{reactionMeta(k).emoji}</span>
              ))}
            </span>
          )}
          <span className="tabular-nums">{total > 0 ? formatCount(total) : ""}</span>
        </button>
        <Menu.Trigger
          aria-label="Choose a reaction"
          className="flex h-9 w-5 items-center justify-center rounded-r-full text-ink-3 opacity-60 hover:bg-like/10 hover:text-like hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100"
        >
          <ChevronDownIcon className="size-3" />
        </Menu.Trigger>
      </div>
      <Menu.Portal>
        <Menu.Content
          align="start"
          sideOffset={4}
          onPointerLeave={(e) => {
            if (e.pointerType === "mouse") setOpen(false);
          }}
          className="z-50 min-w-44 rounded-xl border border-line bg-surface p-1 shadow-[0_8px_30px_rgba(0,0,0,0.12)]"
        >
          <Menu.RadioGroup value={reaction ?? ""} onValueChange={(value) => onReact(value as ReactionKind)}>
            {REACTIONS.map((r) => (
              <Menu.RadioItem
                key={r.kind}
                value={r.kind}
                className="flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm outline-none data-highlighted:bg-sunken data-[state=checked]:font-semibold"
              >
                <span className="text-[18px] leading-none" aria-hidden>
                  {r.emoji}
                </span>
                {r.label}
                {counts[r.kind] > 0 && (
                  <span className="ml-auto text-[12px] text-ink-3 tabular-nums">{formatCount(counts[r.kind])}</span>
                )}
              </Menu.RadioItem>
            ))}
          </Menu.RadioGroup>
          {reacted && (
            <>
              <Menu.Separator className="my-1 h-px bg-line" />
              <Menu.Item
                onSelect={() => onReact(null)}
                className="cursor-pointer rounded-lg px-3 py-2 text-sm text-ink-2 outline-none data-highlighted:bg-sunken"
              >
                Remove reaction
              </Menu.Item>
            </>
          )}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
