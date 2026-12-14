"use client";

import { useLayoutEffect, useRef } from "react";

/** The calendar's sideways scroller, opened at the most recent week (F53). */
export function CalendarScroll({ children, label }: { children: React.ReactNode; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, []);
  return (
    <div
      ref={ref}
      role="region"
      aria-label={label}
      tabIndex={0}
      className="overflow-x-auto pb-2 [scrollbar-width:thin]"
    >
      {children}
    </div>
  );
}
