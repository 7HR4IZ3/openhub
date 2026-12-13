import "server-only";
import { bundledLanguages, codeToHtml, type BundledLanguage } from "shiki";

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
    const body = lines
      .map((l, i) => `<span class="line" data-line="${i + 1}">${escapeHtml(l)}</span>`)
      .join("\n");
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
