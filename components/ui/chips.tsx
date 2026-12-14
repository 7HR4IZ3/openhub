import Link from "next/link";
import { cn } from "@/lib/utils";

export const CHIP =
  "flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[13px] whitespace-nowrap transition-colors";
export const CHIP_ON = "border-accent bg-accent-soft font-medium text-accent";
export const CHIP_OFF = "border-line text-ink-2 hover:bg-sunken hover:text-ink data-[state=open]:bg-sunken";

/**
 * A row of filter chips under a page header that scrolls sideways on phones.
 * `end` sits outside the scrolling part, so it never scrolls out of reach.
 */
export function ChipRow({ children, end }: { children: React.ReactNode; end?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-1 border-b border-line pr-2">
      <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-2 overflow-x-auto py-3 pr-2 pl-4">
        {children}
      </div>
      {end}
    </div>
  );
}

/** A filter chip; the open one is accent on `accent-soft`. */
export function Chip({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      replace
      scroll={false}
      aria-current={active ? "page" : undefined}
      className={cn(
        CHIP,
        active
          ? "border-accent bg-accent-soft font-medium text-accent [&>span]:text-accent/70"
          : "border-line text-ink-2 hover:bg-sunken hover:text-ink",
      )}
    >
      {children}
    </Link>
  );
}
