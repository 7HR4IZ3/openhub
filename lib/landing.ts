/**
 * Pure helpers for the landing page (`/welcome`) and the proxy rule that shows
 * it. No React, no Next.js: the tests run them directly.
 */

/** Set once a signed-out visitor chooses to browse; `/` then shows the feed. */
export const BROWSE_COOKIE = "oh_browse";
/** A year, in seconds. */
export const BROWSE_COOKIE_AGE = 60 * 60 * 24 * 365;

/**
 * What the proxy does with a request for `path`:
 * - `remember`: `/?browse` sets the cookie and redirects to `/`;
 * - `check`: `/` for a visitor without the cookie; signed out, it shows the landing page;
 * - `pass`: anything else.
 */
export function homeRoute({ path, browse, hasCookie }: { path: string; browse: boolean; hasCookie: boolean }) {
  if (path !== "/") return "pass" as const;
  if (browse) return "remember" as const;
  return hasCookie ? ("pass" as const) : ("check" as const);
}

// ------------------------------------------------------------- code tokens

export type TokenKind = "kw" | "str" | "com" | "num" | "fn" | "ty" | "re" | "plain";
export type Token = { kind: TokenKind; text: string };

const KEYWORDS = new Set(
  [
    "import from export type const function return if else throw new try catch let of in typeof null true false",
    "float double long int short char void unsigned signed static struct sizeof for while",
  ]
    .join(" ")
    .split(" "),
);

/**
 * A small tokenizer for the landing page's decorative code (TypeScript and
 * C), so it can be coloured without shipping a highlighter. `inComment` carries a block
 * comment across lines; it returns the state for the next line.
 */
export function tokenizeLine(line: string, inComment = false): { tokens: Token[]; inComment: boolean } {
  const tokens: Token[] = [];
  const push = (kind: TokenKind, text: string) => {
    if (!text) return;
    const last = tokens[tokens.length - 1];
    if (last && last.kind === kind) last.text += text;
    else tokens.push({ kind, text });
  };
  let i = 0;
  if (inComment) {
    const end = line.indexOf("*/");
    if (end < 0) return { tokens: [{ kind: "com", text: line }], inComment: true };
    push("com", line.slice(0, end + 2));
    i = end + 2;
  }
  while (i < line.length) {
    const rest = line.slice(i);
    if (rest.startsWith("/*")) {
      const end = rest.indexOf("*/", 2);
      if (end < 0) {
        push("com", rest);
        return { tokens, inComment: true };
      }
      push("com", rest.slice(0, end + 2));
      i += end + 2;
      continue;
    }
    if (rest.startsWith("//")) {
      push("com", rest);
      break;
    }
    const str = /^(["'`])(?:\\.|(?!\1).)*\1?/.exec(rest);
    if (str) {
      push("str", str[0]);
      i += str[0].length;
      continue;
    }
    const re = /^\/(?![/*])(?:\\.|\[(?:\\.|[^\]])*\]|[^/\\\n])+\/[a-z]*/.exec(rest);
    if (re && /[=(,:]\s*$/.test(line.slice(0, i))) {
      push("re", re[0]);
      i += re[0].length;
      continue;
    }
    const directive = i === 0 || /^\s*$/.test(line.slice(0, i)) ? /^#\s*\w+/.exec(rest) : null;
    if (directive) {
      push("kw", directive[0]);
      i += directive[0].length;
      continue;
    }
    const num = /^(?:0x[\da-f]+|\d[\d_]*(?:\.\d+)?[fFlLuU]?)(?![\w$])/i.exec(rest);
    if (num) {
      push("num", num[0]);
      i += num[0].length;
      continue;
    }
    const word = /^[A-Za-z_$][\w$]*/.exec(rest);
    if (word) {
      const w = word[0];
      const after = rest.slice(w.length);
      const kind: TokenKind = KEYWORDS.has(w) ? "kw" : /^\s*\(/.test(after) ? "fn" : /^[A-Z]/.test(w) ? "ty" : "plain";
      push(kind, w);
      i += w.length;
      continue;
    }
    push("plain", rest.charAt(0));
    i += 1;
  }
  return { tokens, inComment: false };
}

/** Every line of `code`, tokenized, with block comments carried across lines. */
export function tokenize(code: string): Token[][] {
  let inComment = false;
  return code.split("\n").map((line) => {
    const out = tokenizeLine(line, inComment);
    inComment = out.inComment;
    return out.tokens;
  });
}

// --------------------------------------------------------- calendar spell

/** A 5×7 pixel font: just the letters the landing page spells. */
const GLYPHS: Record<string, string[]> = {
  O: [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  P: ["####.", "#...#", "#...#", "####.", "#....", "#....", "#...."],
  E: ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
  N: ["#...#", "##..#", "#.#.#", "#..##", "#...#", "#...#", "#...#"],
  H: ["#...#", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  U: ["#...#", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  B: ["####.", "#...#", "#...#", "####.", "#...#", "#...#", "####."],
  R: ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"],
  A: [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  D: ["####.", "#...#", "#...#", "#...#", "#...#", "#...#", "####."],
};

export type SpellCell = { col: number; row: number; step: 0 | 1 | 2 | 3; glyph: boolean };

/** A small deterministic hash, so the server and the browser draw the same grid. */
function noise(col: number, row: number, seed: number): number {
  let h = (col * 374761393 + row * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * A contributions calendar, `cols` weeks wide and seven days tall, with
 * `word` drawn across its middle. Cells in a letter are `glyph`; the rest get
 * a believable amount of activity. Throws for a letter the font lacks or a
 * word too wide for the grid.
 */
export function spellCalendar(word: string, cols: number, seed = 7): SpellCell[] {
  const letters = word.toUpperCase().split("");
  const width = letters.length * 6 - 1;
  if (width > cols) throw new Error(`"${word}" needs ${width} columns`);
  const start = Math.floor((cols - width) / 2);
  const lit = new Set<string>();
  letters.forEach((ch, n) => {
    const glyph = GLYPHS[ch];
    if (!glyph) throw new Error(`No glyph for "${ch}"`);
    glyph.forEach((line, row) =>
      line.split("").forEach((px, x) => {
        if (px === "#") lit.add(`${start + n * 6 + x}:${row}`);
      }),
    );
  });
  const cells: SpellCell[] = [];
  for (let col = 0; col < cols; col++) {
    for (let row = 0; row < 7; row++) {
      const r = noise(col, row, seed);
      const step = (r < 0.42 ? 0 : r < 0.72 ? 1 : r < 0.93 ? 2 : 3) as SpellCell["step"];
      cells.push({ col, row, step, glyph: lit.has(`${col}:${row}`) });
    }
  }
  return cells;
}

// ------------------------------------------------------------- URL swap

const SCRAMBLE = "{}[]<>/\\=+*#%&$@~^_;:!?abcdefghijklmnopqrstuvwxyz0123456789";

/**
 * One frame of a text morph from `from` to `to`. `t` runs from 0 to 1; each
 * character settles in turn, left to right, and scrambles until it does.
 * `tick` picks the scramble glyphs, so the same tick draws the same frame.
 */
export function morphFrame(from: string, to: string, t: number, tick = 0): string {
  const length = Math.max(from.length, to.length);
  const p = Math.min(1, Math.max(0, t));
  let out = "";
  for (let i = 0; i < length; i++) {
    // Character i scrambles over a window that slides along the word.
    const begin = (i / length) * 0.6;
    const end = begin + 0.4;
    if (p >= end) out += to[i] ?? "";
    else if (p <= begin) out += from[i] ?? "";
    else out += SCRAMBLE[Math.floor(noise(i, tick, 3) * SCRAMBLE.length)];
  }
  return out;
}

/**
 * Splits a GitHub link for the swap demo: the part before the host, the
 * `github.com` host itself, and the rest. Null for anything else.
 */
export function splitGitHubLink(input: string): { before: string; host: string; rest: string } | null {
  const m = /^(\s*(?:https?:\/\/)?(?:www\.)?)(github\.com)(\/[^\s]*)\s*$/i.exec(input);
  return m ? { before: (m[1] ?? "").trim(), host: m[2] ?? "github.com", rest: m[3] ?? "/" } : null;
}

/** Where a swapped link lands, in words, from `swapTarget`'s answer. */
export function describeSwap(target: string | null): string {
  if (!target) return "Not a page OpenHub can open";
  if (target.startsWith("/compose?")) return "Write, with the change attached";
  const parts = (target.split(/[?#]/)[0] ?? "").split("/").filter(Boolean);
  if (parts[0] !== "repos") return "OpenHub";
  if (parts.length === 2) return "The owner's page";
  if (parts[3] === "blob") return "The reader, at that file";
  if (parts[3] === "tree") return parts.length > 5 ? "The reader, at that folder" : "The reader, at that branch";
  return "The repository";
}
