"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * A tall section whose sticky stage plays as you scroll through it. Sets
 * `--p` from 0 (stage pinned) to 1 (about to leave) and `data-step` (0 to
 * `steps - 1`) on the section, once a frame. Without JavaScript, or with
 * reduced motion, the CSS lays the steps out side by side instead.
 */
export function ScrollStage({
  children,
  className,
  steps,
  id,
  label,
}: {
  children: ReactNode;
  className?: string;
  steps: number;
  id?: string;
  label?: string;
}) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    el.dataset.live = "on";
    let frame = 0;
    const paint = () => {
      frame = 0;
      const box = el.getBoundingClientRect();
      const run = box.height - window.innerHeight;
      const p = run > 0 ? Math.min(1, Math.max(0, -box.top / run)) : 0;
      el.style.setProperty("--p", p.toFixed(4));
      el.dataset.step = String(Math.min(steps - 1, Math.floor(p * steps)));
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(paint);
    };
    paint();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      delete el.dataset.live;
    };
  }, [steps]);
  return (
    <section ref={ref} className={className} id={id} aria-label={label} data-step="0">
      {children}
    </section>
  );
}
