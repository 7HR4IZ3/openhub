"use client";

import Link from "next/link";
import { cn } from "@/lib/utils";

export type TabItem = {
  key: string;
  label: React.ReactNode;
  active: boolean;
  /** A route tab; otherwise `onSelect` switches in place. */
  href?: string;
  onSelect?: () => void;
};

/** A row of tabs under a page header, with the active one underlined. */
export function Tabs({ items, label, className }: { items: TabItem[]; label: string; className?: string }) {
  return (
    <div role="tablist" aria-label={label} className={cn("flex overflow-x-auto px-2", className)}>
      {items.map((item) => {
        const body = (
          <>
            {item.label}
            {item.active && <span className="absolute inset-x-3 bottom-0 h-[3px] rounded-full bg-accent" aria-hidden />}
          </>
        );
        const cls = cn(
          "relative flex h-12 shrink-0 items-center px-4 text-[15px] whitespace-nowrap text-ink-3 transition-colors hover:bg-sunken hover:text-ink",
          item.active && "font-semibold text-ink",
        );
        return item.href ? (
          <Link
            key={item.key}
            href={item.href}
            role="tab"
            aria-selected={item.active}
            replace
            scroll={false}
            className={cls}
          >
            {body}
          </Link>
        ) : (
          <button key={item.key} type="button" role="tab" aria-selected={item.active} onClick={item.onSelect} className={cls}>
            {body}
          </button>
        );
      })}
    </div>
  );
}
