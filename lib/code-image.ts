/*
 * Layout for "Copy as image" (F31): a snippet drawn as a PNG. Pure, so the
 * route handlers and tests share it. The code itself always comes from the
 * server: a stored post's excerpt, or lines fetched at a full commit.
 */

/** A run of text in one colour (null: the default ink). */
export type CodeSpan = { text: string; color: string | null };

export const CODE_IMAGE_WIDTH = 1200;
/** More lines than this are cut, with a "+N more lines" row. */
export const CODE_IMAGE_MAX_LINES = 60;
/** Characters per line at 22px Geist Mono inside the frame. */
export const CODE_IMAGE_MAX_CHARS = 74;
export const CODE_IMAGE_LINE_HEIGHT = 34;

const PAD = 48;
const HEADER = 40;
const PANEL_PAD = 22;
const FOOTER = 64;

/** The image's height for `lines` rows of code (plus the "more" row when cut). */
export function codeImageHeight(lines: number, cut: boolean): number {
  const rows = Math.max(1, Math.min(lines, CODE_IMAGE_MAX_LINES)) + (cut ? 1 : 0);
  return PAD * 2 + HEADER + PANEL_PAD * 2 + rows * CODE_IMAGE_LINE_HEIGHT + FOOTER;
}

/**
 * Expands tabs to two spaces and cuts a line to `max` characters, ending in
 * "…", keeping each span's colour.
 */
export function clipSpans(line: CodeSpan[], max = CODE_IMAGE_MAX_CHARS): CodeSpan[] {
  const out: CodeSpan[] = [];
  let left = max;
  const total = line.reduce((n, s) => n + s.text.replace(/\t/g, "  ").length, 0);
  const cutting = total > max;
  if (cutting) left = max - 1;
  for (const span of line) {
    if (left <= 0) break;
    const text = span.text.replace(/\t/g, "  ");
    const piece = text.slice(0, left);
    left -= piece.length;
    if (piece) out.push({ text: piece, color: span.color });
  }
  if (cutting) out.push({ text: "…", color: null });
  return out;
}

/** Splits plain code into one uncoloured span per line. */
export function plainSpans(code: string): CodeSpan[][] {
  return code
    .replace(/\r\n?/g, "\n")
    .replace(/\n$/, "")
    .split("\n")
    .map((text) => [{ text, color: null }]);
}

/** The rows to draw: at most `CODE_IMAGE_MAX_LINES`, clipped, and how many were left out. */
export function codeImageRows(lines: CodeSpan[][]): { rows: CodeSpan[][]; more: number } {
  const rows = lines.slice(0, CODE_IMAGE_MAX_LINES).map((l) => clipSpans(l));
  return { rows, more: Math.max(0, lines.length - CODE_IMAGE_MAX_LINES) };
}

/**
 * Line numbers for an excerpt's rows: one per line of each range, with a
 * gap row (null) between ranges so a multi-range excerpt reads as cut.
 * `lines` holds the ranges' lines one after another.
 */
export function withGaps<T>(
  lines: readonly T[],
  ranges: readonly { start: number; end: number }[],
  gap: T,
): { lines: T[]; numbers: (number | null)[] } {
  const out: T[] = [];
  const numbers: (number | null)[] = [];
  let at = 0;
  for (const [i, r] of ranges.entries()) {
    if (i > 0) {
      out.push(gap);
      numbers.push(null);
    }
    for (let n = r.start; n <= r.end && at < lines.length; n++) {
      out.push(lines[at++]!);
      numbers.push(n);
    }
  }
  return { lines: out, numbers };
}

/** A file name safe to save the image as: `lib.rs-L10-20.png`. */
export function codeImageFilename(path: string, start: number, end: number): string {
  const name = (path.split("/").pop() || "code").replace(/[^\w.-]+/g, "_");
  return `${name}-L${start}${end !== start ? `-${end}` : ""}.png`;
}
