"use client";

import { useEffect, type RefObject } from "react";
import { MAX_SEEN, MAX_VIEW_BATCH, VIEW_FLUSH_MS, VIEW_THRESHOLD, VIEW_VISIBLE_MS } from "@/lib/views";

/*
 * Counting views (F25). A card that stays at least half on screen for a
 * second is noted once per tab session; notes are sent to /api/views at
 * most every ten seconds, 50 at a time, and when the page is hidden.
 */

const SEEN_KEY = "openhub:viewed";
let seen: string[] | null = null;
const queue = new Set<string>();
let timer: ReturnType<typeof setTimeout> | null = null;
let lastSent = 0;
let listening = false;

function seenList(): string[] {
  if (seen === null) {
    try {
      const raw: unknown = JSON.parse(window.sessionStorage.getItem(SEEN_KEY) ?? "[]");
      seen = Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : [];
    } catch {
      seen = [];
    }
  }
  return seen;
}

function send() {
  timer = null;
  if (queue.size === 0) return;
  const ids = [...queue].slice(0, MAX_VIEW_BATCH);
  for (const id of ids) queue.delete(id);
  lastSent = Date.now();
  void fetch("/api/views", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ids }),
    keepalive: true,
  }).catch(() => {});
  if (queue.size > 0) schedule();
}

function schedule() {
  if (timer !== null) return;
  timer = setTimeout(send, Math.max(0, lastSent + VIEW_FLUSH_MS - Date.now()));
}

function note(postId: string) {
  const list = seenList();
  if (list.includes(postId)) return;
  list.push(postId);
  if (list.length > MAX_SEEN) list.splice(0, list.length - MAX_SEEN);
  try {
    window.sessionStorage.setItem(SEEN_KEY, JSON.stringify(list));
  } catch {
    // A full or blocked storage only means a revisit may count again.
  }
  queue.add(postId);
  if (!listening) {
    listening = true;
    // Leaving the page sends what is waiting, without waiting for the gap.
    window.addEventListener("pagehide", send);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") send();
    });
  }
  schedule();
}

/** Notes `postId` as seen once the element has been half on screen for a second. Off for your own posts. */
export function useViewTracking(ref: RefObject<HTMLElement | null>, postId: string, enabled: boolean) {
  useEffect(() => {
    const el = ref.current;
    if (!enabled || !el || typeof IntersectionObserver === "undefined") return;
    if (seenList().includes(postId)) return;
    let wait: ReturnType<typeof setTimeout> | null = null;
    const observer = new IntersectionObserver(
      ([entry]) => {
        // A post taller than two screens is never half visible: filling half the screen counts too.
        const screen = entry?.rootBounds?.height ?? window.innerHeight;
        const visible =
          !!entry?.isIntersecting &&
          (entry.intersectionRatio >= VIEW_THRESHOLD || entry.intersectionRect.height >= screen * VIEW_THRESHOLD);
        if (visible) {
          wait ??= setTimeout(() => {
            note(postId);
            observer.disconnect();
          }, VIEW_VISIBLE_MS);
        } else if (wait !== null) {
          clearTimeout(wait);
          wait = null;
        }
      },
      { threshold: Array.from({ length: 21 }, (_, i) => i / 20) },
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
      if (wait !== null) clearTimeout(wait);
    };
  }, [ref, postId, enabled]);
}
