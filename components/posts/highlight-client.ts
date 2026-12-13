"use client";

import type { HighlighterGeneric } from "shiki";

const THEMES = { light: "github-light", dark: "github-dark-dimmed" } as const;

let highlighter: Promise<HighlighterGeneric<string, string>> | null = null;

function getHighlighter() {
  highlighter ??= import("shiki").then(({ createHighlighter }) =>
    createHighlighter({ themes: [THEMES.light, THEMES.dark], langs: [] }),
  ) as Promise<HighlighterGeneric<string, string>>;
  return highlighter;
}

const cache = new Map<string, string>();

/** Highlights code in the browser, loading Shiki and the grammar on demand. */
export async function highlightToHtml(code: string, lang: string): Promise<string> {
  const key = `${lang}\u0000${code}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const { bundledLanguages } = await import("shiki");
  const h = await getHighlighter();
  let useLang = "text";
  if (lang in bundledLanguages) {
    if (!h.getLoadedLanguages().includes(lang)) await h.loadLanguage(lang as never);
    useLang = lang;
  }
  const html = h.codeToHtml(code, { lang: useLang, themes: THEMES, defaultColor: false });
  if (cache.size > 200) cache.clear();
  cache.set(key, html);
  return html;
}
