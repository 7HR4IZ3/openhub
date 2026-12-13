"use client";

import { useId, useState } from "react";
import { cn } from "@/lib/utils";

export type Suggestion = {
  /** What goes into the field when chosen. */
  value: string;
  /** Shown instead of `value`, if given. */
  label?: React.ReactNode;
  /** A muted note on the right, such as "default" or "tag". */
  hint?: React.ReactNode;
  /** A second muted line, such as a repository's description. */
  detail?: string | null;
};

/**
 * A text field with a list of suggestions under it (the ARIA combobox
 * pattern). Typing filters nothing itself: the caller passes the
 * suggestions for the current text. Arrow keys move through the list, Enter
 * or a click chooses, Escape closes it. Enter and Escape reach the caller's
 * own handlers when the list is closed or nothing is highlighted, so a form
 * still submits on Enter.
 */
export function SuggestInput({
  value,
  onChange,
  onPick,
  suggestions,
  loading = false,
  empty = null,
  align = "left",
  className,
  listClassName,
  ref,
  ...input
}: Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange"> & {
  value: string;
  onChange: (value: string) => void;
  /** Called after a suggestion fills the field. */
  onPick?: (value: string) => void;
  suggestions: Suggestion[];
  loading?: boolean;
  /** Shown when nothing matches and nothing is loading. */
  empty?: string | null;
  /** Which edge of the field the list lines up with. */
  align?: "left" | "right";
  listClassName?: string;
  ref?: React.Ref<HTMLInputElement>;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const showEmpty = !loading && suggestions.length === 0 && !!empty && value.trim() !== "";
  const expanded = open && (suggestions.length > 0 || loading || showEmpty);
  const highlighted = active >= 0 && active < suggestions.length ? active : -1;

  function choose(s: Suggestion) {
    onChange(s.value);
    setOpen(false);
    setActive(-1);
    onPick?.(s.value);
  }

  return (
    <div className="relative min-w-0 flex-1">
      <input
        {...input}
        ref={ref}
        value={value}
        role="combobox"
        aria-expanded={expanded}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={highlighted >= 0 ? `${id}-${highlighted}` : undefined}
        autoComplete="off"
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
          setActive(-1);
        }}
        onFocus={(e) => {
          setOpen(true);
          input.onFocus?.(e);
        }}
        onBlur={(e) => {
          setOpen(false);
          setActive(-1);
          input.onBlur?.(e);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && suggestions.length > 0) {
            e.preventDefault();
            setOpen(true);
            setActive((a) => (a + 1) % suggestions.length);
          } else if (e.key === "ArrowUp" && suggestions.length > 0) {
            e.preventDefault();
            setOpen(true);
            setActive((a) => (a <= 0 ? suggestions.length - 1 : a - 1));
          } else if (e.key === "Enter" && expanded && highlighted >= 0) {
            e.preventDefault();
            e.stopPropagation();
            choose(suggestions[highlighted]!);
          } else if (e.key === "Escape" && expanded) {
            e.preventDefault();
            e.stopPropagation();
            setOpen(false);
            setActive(-1);
          } else {
            input.onKeyDown?.(e);
          }
        }}
        className={className}
      />
      {expanded && (
        <ul
          id={`${id}-list`}
          role="listbox"
          className={cn(
            "absolute top-full z-30 mt-1 max-h-64 w-max max-w-[min(22rem,calc(100vw-2rem))] min-w-full overflow-y-auto rounded-lg border border-line bg-surface py-1 shadow-[0_8px_24px_rgba(0,0,0,0.12)]",
            align === "right" ? "right-0" : "left-0",
            listClassName,
          )}
        >
          {suggestions.map((s, i) => (
            <li
              key={s.value}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === highlighted}
              // Keep focus in the field, so choosing doesn't blur it first.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(s)}
              onMouseMove={() => setActive(i)}
              className={cn(
                "flex cursor-pointer flex-col px-3 py-1.5 text-[13px]",
                i === highlighted ? "bg-accent/10 text-ink" : "text-ink-2",
              )}
            >
              <span className="flex min-w-0 items-center gap-3">
                <span className="min-w-0 flex-1 truncate font-mono">{s.label ?? s.value}</span>
                {s.hint && <span className="shrink-0 text-[12px] text-ink-3">{s.hint}</span>}
              </span>
              {s.detail && <span className="truncate text-[12px] text-ink-3">{s.detail}</span>}
            </li>
          ))}
          {loading && suggestions.length === 0 && (
            <li aria-hidden className="space-y-1.5 px-3 py-2">
              <span className="block h-3 w-32 animate-pulse rounded bg-sunken" />
              <span className="block h-3 w-24 animate-pulse rounded bg-sunken" />
            </li>
          )}
          {showEmpty && <li className="px-3 py-1.5 text-[13px] text-ink-3">{empty}</li>}
        </ul>
      )}
    </div>
  );
}
