"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { decodeTourProgress, encodeTourProgress, tourProgressKey, type TourProgress } from "@/lib/tours";

/** A tour's progress on this device; nothing when storage is off or full. */
export function readTourProgress(tourId: string, count: number): TourProgress {
  try {
    return decodeTourProgress(window.localStorage.getItem(tourProgressKey(tourId)), count);
  } catch {
    return { last: null, visited: new Set() };
  }
}

// Views of a tour's progress on this page, told when a step is marked.
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Another tab reading the same tour.
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function writeTourProgress(tourId: string, p: TourProgress) {
  try {
    window.localStorage.setItem(tourProgressKey(tourId), encodeTourProgress(p));
  } catch {
    // Private windows and full storage: the tour still works, without memory.
  }
  listeners.forEach((l) => l());
}

function stored(tourId: string): string | null {
  try {
    return window.localStorage.getItem(tourProgressKey(tourId));
  } catch {
    return null;
  }
}

/**
 * Where the reader has been in a tour. With `n`, opening that step marks it
 * visited and the last one read. Empty on the server and until hydration.
 */
export function useTourProgress(tourId: string, count: number, n: number | null = null): TourProgress {
  const raw = useSyncExternalStore(
    subscribe,
    () => stored(tourId),
    () => null,
  );
  useEffect(() => {
    if (n === null || n < 1 || n > count) return;
    const p = readTourProgress(tourId, count);
    if (p.last === n && p.visited.has(n)) return;
    p.visited.add(n);
    p.last = n;
    writeTourProgress(tourId, p);
  }, [tourId, count, n]);
  return useMemo(() => decodeTourProgress(raw, count), [raw, count]);
}
