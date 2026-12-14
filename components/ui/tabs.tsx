"use client";

import Link from "next/link";
import { useLayoutEffect, useRef } from "react";
import { cn } from "@/lib/utils";

export type TabItem = {
  key: string;
  label: React.ReactNode;
  active: boolean;
  /** A route tab; otherwise `onSelect` switches in place. */
  href?: string;
  onSelect?: () => void;
};

/**
 * A row of tabs under a page header, with the active one underlined. When
 * they don't fit (a phone), the row scrolls sideways and opens with the
 * active tab in view.
 */
export function Tabs({ items, label, className }: { items: TabItem[]; label: string; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const active = items.find((i) => i.active)?.key;
  useLayoutEffect(() => {
    const row = ref.current;
    const tab = row?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!row || !tab || row.scrollWidth <= row.clientWidth) return;
    const r = row.getBoundingClientRect();
    const t = tab.getBoundingClientRect();
    if (t.left < r.left) row.scrollLeft += t.left - r.left - 8;
    else if (t.right > r.right) row.scrollLeft += t.right - r.right + 8;
  }, [active]);
  return (
    <div ref={ref} role="tablist" aria-label={label} className={cn("flex overflow-x-auto px-2", className)}>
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
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={item.active}
            onClick={item.onSelect}
            className={cls}
          >
            {body}
          </button>
        );
      })}
    </div>
  );
}
