"use client";

import { useSyncExternalStore } from "react";

/*
 * "Pick lines in the reader" from a tour's Add a step: the tour is
 * remembered for this tab, the reader offers "Add to tour" for a selection
 * in the tour's repository, and the tour's page takes the lines' link back
 * into its form. Nothing leaves the browser until the owner adds the step.
 */

const PICK = "openhub:tour-pick";
const PICKED = "openhub:tour-picked";

/** The tour lines are being picked for. */
export type TourPick = {
  /** The tour's page, to return to. */
  home: string;
  title: string;
  /** The tour's repository (`owner/repo`), when it has one; selections elsewhere can't be added. */
  repo: string | null;
};

function read(key: string): string | null {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null) {
  try {
    if (value === null) window.sessionStorage.removeItem(key);
    else window.sessionStorage.setItem(key, value);
  } catch {
    // Storage off: picking in the reader just isn't offered back.
  }
}

/** Remembers the tour before opening the reader. */
export function startTourPick(pick: TourPick) {
  write(PICK, JSON.stringify(pick));
}

export function parseTourPick(raw: string | null): TourPick | null {
  if (!raw) return null;
  try {
    const p = JSON.parse(raw) as Partial<TourPick>;
    if (typeof p.home !== "string" || !p.home.startsWith("/u/") || typeof p.title !== "string") return null;
    return { home: p.home, title: p.title, repo: typeof p.repo === "string" ? p.repo : null };
  } catch {
    return null;
  }
}

const noSubscribe = () => () => {};

/** The tour being picked for in this tab, if any; null on the server. */
export function useTourPick(): TourPick | null {
  const raw = useSyncExternalStore(
    noSubscribe,
    () => read(PICK),
    () => null,
  );
  return parseTourPick(raw);
}

/** Hands the reader's link back to the tour's form, and ends the pick. */
export function finishTourPick(link: string) {
  write(PICKED, link);
  write(PICK, null);
}

/** The link picked in the reader, waiting for the tour's form; null on the server and once taken. */
export function usePickedLink(): string | null {
  return useSyncExternalStore(
    noSubscribe,
    () => read(PICKED),
    () => null,
  );
}

export function clearPickedLink() {
  write(PICKED, null);
}
