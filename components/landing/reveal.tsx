"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * Plays its CSS entrance once it scrolls into view: `data-armed` while
 * waiting, `data-in` once seen. Without JavaScript, or with reduced motion,
 * neither is set and the CSS shows the finished state.
 */
export function Reveal({ children, className, label }: { children: ReactNode; className?: string; label?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    el.dataset.armed = "";
    const seen = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        el.dataset.in = "";
        seen.disconnect();
      },
      { threshold: 0.4 },
    );
    seen.observe(el);
    return () => seen.disconnect();
  }, []);
  return (
    <div ref={ref} className={className} role={label ? "img" : undefined} aria-label={label}>
      {children}
    </div>
  );
}
