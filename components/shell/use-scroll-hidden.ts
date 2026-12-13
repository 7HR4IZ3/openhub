"use client";

import { useEffect, useState } from "react";

/**
 * True while the user is scrolling down past the top of the page, so mobile
 * chrome can slide away and give the content the screen. Scrolling up, or
 * reaching the top, brings it back.
 */
export function useScrollHidden(threshold = 64): boolean {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    let last = window.scrollY;
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const y = window.scrollY;
        const delta = y - last;
        if (y < threshold) setHidden(false);
        else if (delta > 6) setHidden(true);
        else if (delta < -6) setHidden(false);
        last = y;
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
    };
  }, [threshold]);
  return hidden;
}
