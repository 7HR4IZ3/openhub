import "server-only";
import { bundledLanguages, codeToHtml, codeToTokens, type BundledLanguage } from "shiki";
import { plainSpans, type CodeSpan } from "@/lib/code-image";

export const SHIKI_THEMES = { light: "github-light", dark: "github-dark-dimmed" } as const;

/** Files above this many lines render without syntax colour to stay fast. */
const HIGHLIGHT_LINE_LIMIT = 6000;

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * Renders a file as numbered lines. Each line is
 * `<span class="line" data-line="n">…</span>`; the client viewer adds line
 * numbers and selection with CSS and event delegation.
 */
export async function highlightFile(code: string, lang: string): Promise<string> {
  const lineCount = code.split("\n").length;
  const known = lang in bundledLanguages;
  if (!known || lineCount > HIGHLIGHT_LINE_LIMIT) {
    const lines = code.replace(/\r\n?/g, "\n").replace(/\n$/, "").split("\n");
    const body = lines.map((l, i) => `<span class="line" data-line="${i + 1}">${escapeHtml(l)}</span>`).join("\n");
    return `<pre class="shiki"><code>${body}</code></pre>`;
  }
  return codeToHtml(code.replace(/\r\n?/g, "\n").replace(/\n$/, ""), {
    lang: lang as BundledLanguage,
    themes: SHIKI_THEMES,
    defaultColor: false,
    transformers: [
      {
        line(node, line) {
          node.properties["data-line"] = line;
        },
      },
    ],
  });
}

/**
 * Colours a snippet for a picture (F31): each line as runs of text with
 * the light theme's colour. Unknown languages come back uncoloured.
 */
export async function highlightSpans(code: string, lang: string): Promise<CodeSpan[][]> {
  const text = code.replace(/\r\n?/g, "\n").replace(/\n$/, "");
  if (!(lang in bundledLanguages)) return plainSpans(text);
  const { tokens } = await codeToTokens(text, { lang: lang as BundledLanguage, theme: SHIKI_THEMES.light });
  return tokens.map((line) => line.map((t) => ({ text: t.content, color: t.color ?? null })));
}

/** Snippets coloured recently, shared by everyone reading the same feed. */
const snippetCache = new Map<string, string>();
const SNIPPET_CACHE_SIZE = 2000;

/**
 * Colours a post's code excerpt for the browser, matching what the client
 * would render: themed spans, one `.line` per line. The process keeps the
 * results, since feeds show the same excerpts to many readers.
 */
export async function highlightSnippet(code: string, lang: string): Promise<string> {
  const key = `${lang}\u0000${code}`;
  const hit = snippetCache.get(key);
  if (hit !== undefined) {
    // Refresh its place so the cache drops the least recently used first.
    snippetCache.delete(key);
    snippetCache.set(key, hit);
    return hit;
  }
  const html = await codeToHtml(code, {
    lang: lang in bundledLanguages ? (lang as BundledLanguage) : "text",
    themes: SHIKI_THEMES,
    defaultColor: false,
  });
  snippetCache.set(key, html);
  if (snippetCache.size > SNIPPET_CACHE_SIZE) snippetCache.delete(snippetCache.keys().next().value!);
  return html;
}
