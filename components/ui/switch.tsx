"use client";

import { cn } from "@/lib/utils";

/** An on/off switch: an accent track when on, a quiet outline when off. */
export function Switch({
  checked,
  onChange,
  label,
  id,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  id?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      id={id}
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative inline-flex h-6 w-10 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
        checked ? "border-accent bg-accent" : "border-line-strong bg-sunken",
      )}
    >
      <span
        aria-hidden
        className={cn(
          "absolute top-1/2 size-[18px] -translate-y-1/2 rounded-full shadow-sm transition-[left,background-color]",
          checked ? "left-[19px] bg-surface" : "left-[2px] bg-ink-3",
        )}
      />
    </button>
  );
}
