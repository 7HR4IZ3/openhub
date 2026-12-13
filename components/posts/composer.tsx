"use client";

import { ConvexError } from "convex/values";
import { cn } from "@/lib/utils";

/** Shared pieces of the post forms: the composer (`PostComposer`), the editor and Write. */

export const MAX_BODY = 4000;

export function errorMessage(e: unknown): string {
  if (e instanceof ConvexError && typeof e.data === "string") return e.data;
  return "Something went wrong. Try again.";
}

/** The characters left, shown once fewer than 500 remain. */
export function Remaining({ length, max = MAX_BODY }: { length: number; max?: number }) {
  const remaining = max - length;
  return (
    <span
      className={cn("text-xs tabular-nums text-ink-3", remaining < 200 && "text-ink-2", remaining < 0 && "text-danger")}
      aria-live="polite"
    >
      {remaining < Math.min(500, max / 4) ? remaining : ""}
    </span>
  );
}

/** Grows a textarea with its text. */
export function autoGrow(el: HTMLTextAreaElement) {
  el.style.height = "auto";
  el.style.height = `${el.scrollHeight}px`;
}
