"use client";

import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";

/**
 * A box that tells its CSS where the pointer is: `--px`/`--py` in pixels
 * from its top left, `--mx`/`--my` from -1 to 1 across it, and `data-pointer`
 * is "on" while the pointer is over it. Updates once a frame. Without a fine pointer
 * nothing is set, and the CSS falls back to its idle animation.
 */
export function PointerField({
  children,
  className,
  style,
  as = "div",
  id,
}: {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  as?: "div" | "section" | "footer";
  id?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // Each allowed tag is a plain block element; type them all as a div.
  const Tag = as as "div";
  useEffect(() => {
    const el = ref.current;
    if (!el || !window.matchMedia("(pointer: fine)").matches) return;
    let frame = 0;
    let last: PointerEvent | null = null;
    const paint = () => {
      frame = 0;
      if (!last) return;
      const box = el.getBoundingClientRect();
      const x = last.clientX - box.left;
      const y = last.clientY - box.top;
      el.style.setProperty("--px", `${x.toFixed(1)}px`);
      el.style.setProperty("--py", `${y.toFixed(1)}px`);
      el.style.setProperty("--mx", ((x / box.width) * 2 - 1).toFixed(3));
      el.style.setProperty("--my", ((y / box.height) * 2 - 1).toFixed(3));
    };
    const move = (e: PointerEvent) => {
      last = e;
      if (!frame) frame = requestAnimationFrame(paint);
    };
    const enter = (e: PointerEvent) => {
      el.dataset.pointer = "on";
      move(e);
    };
    const leave = () => {
      delete el.dataset.pointer;
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerenter", enter);
    el.addEventListener("pointerleave", leave);
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerenter", enter);
      el.removeEventListener("pointerleave", leave);
    };
  }, []);
  return (
    <Tag ref={ref} className={className} style={style} id={id}>
      {children}
    </Tag>
  );
}
