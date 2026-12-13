"use client";

import { HIGHLIGHT_BATCH, HIGHLIGHT_MAX_CHARS } from "@/lib/source";

/**
 * Code colour for excerpts comes from the server (`/api/highlight`), so the
 * browser never downloads or runs Shiki. Snippets that reach the screen
 * together share one request.
 */

const cache = new Map<string, string>();
const keyOf = (code: string, lang: string) => `${lang}\u0000${code}`;

type Waiting = { code: string; lang: string; resolve: (html: string) => void; reject: (e: unknown) => void };
const waiting: Waiting[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

function remember(key: string, html: string) {
  if (cache.size > 300) cache.clear();
  cache.set(key, html);
}

async function flush() {
  timer = null;
  const batch = waiting.splice(0, HIGHLIGHT_BATCH);
  if (waiting.length > 0) timer = setTimeout(flush, 0);
  try {
    const res = await fetch("/api/highlight", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items: batch.map(({ code, lang }) => ({ code, lang })) }),
    });
    if (!res.ok) throw new Error(`highlight ${res.status}`);
    const { html } = (await res.json()) as { html: string[] };
    batch.forEach((w, i) => {
      const h = html[i];
      if (h === undefined) return w.reject(new Error("highlight missing"));
      remember(keyOf(w.code, w.lang), h);
      w.resolve(h);
    });
  } catch (e) {
    batch.forEach((w) => w.reject(e));
  }
}

/** Colours a code excerpt, from the cache or the server. */
export function highlightToHtml(code: string, lang: string): Promise<string> {
  const hit = cache.get(keyOf(code, lang));
  if (hit !== undefined) return Promise.resolve(hit);
  if (code.length > HIGHLIGHT_MAX_CHARS) return Promise.reject(new Error("too long"));
  return new Promise((resolve, reject) => {
    waiting.push({ code, lang, resolve, reject });
    // A short wait gathers the snippets that appear together.
    timer ??= setTimeout(flush, 16);
  });
}

/** A coloured excerpt already known, for painting without a flash. */
export function cachedHighlight(code: string, lang: string): string | null {
  return cache.get(keyOf(code, lang)) ?? null;
}

/** Seeds colour the server already rendered, e.g. with a preloaded feed. */
export function primeHighlights(entries: readonly { code: string; lang: string; html: string }[]) {
  for (const e of entries) remember(keyOf(e.code, e.lang), e.html);
}
