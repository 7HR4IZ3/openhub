/**
 * Pure text edits for the code editor in Write (`components/posts/code-editor.tsx`):
 * indenting, outdenting and keeping indentation on a new line. Positions are
 * string offsets, as a textarea's selection gives them.
 */

export type TextEdit = {
  /** The whole new text. */
  text: string;
  selectionStart: number;
  selectionEnd: number;
};

/** The file's indentation: a tab if lines start with tabs, else the smallest run of leading spaces (2 by default). */
export function indentUnit(code: string): string {
  let tabs = 0;
  let spaced = 0;
  let smallest = Infinity;
  for (const line of code.split("\n")) {
    if (line.startsWith("\t")) tabs++;
    const m = /^( +)\S/.exec(line);
    if (m) {
      spaced++;
      smallest = Math.min(smallest, m[1]!.length);
    }
  }
  if (tabs > spaced) return "\t";
  if (smallest === Infinity) return "  ";
  return " ".repeat(Math.min(Math.max(smallest, 2), 8));
}

/** Offsets of the first and last line touched by a selection: [start of first line, end of last line]. */
function lineBlock(text: string, start: number, end: number): [number, number] {
  const from = text.lastIndexOf("\n", start - 1) + 1;
  // A selection ending just after a newline doesn't take in the next line.
  const stop = end > start && text[end - 1] === "\n" ? end - 1 : end;
  const nl = text.indexOf("\n", stop);
  return [from, nl === -1 ? text.length : nl];
}

/**
 * Tab: a collapsed caret gets one unit of indentation; a selection over
 * several lines (or a whole line) indents every line in it.
 */
export function indent(text: string, start: number, end: number, unit: string): TextEdit {
  const multi = text.slice(start, end).includes("\n");
  if (!multi) {
    return {
      text: text.slice(0, start) + unit + text.slice(end),
      selectionStart: start + unit.length,
      selectionEnd: start + unit.length,
    };
  }
  const [from, to] = lineBlock(text, start, end);
  const lines = text.slice(from, to).split("\n");
  const next = lines.map((l) => (l.length > 0 ? unit + l : l));
  const added = next.join("\n").length - (to - from);
  return {
    text: text.slice(0, from) + next.join("\n") + text.slice(to),
    selectionStart: start + (lines[0]!.length > 0 ? unit.length : 0),
    selectionEnd: end + added,
  };
}

/** Shift+Tab: removes up to one unit of indentation from each line the selection touches. */
export function outdent(text: string, start: number, end: number, unit: string): TextEdit {
  const [from, to] = lineBlock(text, start, end);
  const lines = text.slice(from, to).split("\n");
  const width = unit === "\t" ? 1 : unit.length;
  const removed: number[] = [];
  const next = lines.map((l) => {
    const m = /^[ \t]*/.exec(l)![0];
    let n = 0;
    if (m.startsWith("\t")) n = 1;
    else while (n < width && m[n] === " ") n++;
    removed.push(n);
    return l.slice(n);
  });
  const total = removed.reduce((a, b) => a + b, 0);
  const firstLineStart = from;
  return {
    text: text.slice(0, from) + next.join("\n") + text.slice(to),
    selectionStart: Math.max(firstLineStart, start - removed[0]!),
    selectionEnd: Math.max(firstLineStart, end - total),
  };
}

/**
 * Enter: a new line with the current line's indentation, one unit more
 * after an opening bracket or a colon, and the closing bracket moved to its
 * own line when the caret sits between a pair.
 */
export function newline(text: string, start: number, end: number, unit: string): TextEdit {
  const lineStart = text.lastIndexOf("\n", start - 1) + 1;
  const before = text.slice(lineStart, start);
  const lead = /^[ \t]*/.exec(before)![0];
  const opens = /[{[(:]\s*$/.test(before);
  const closes = /^\s*[}\])]/.test(
    text.slice(end, text.indexOf("\n", end) === -1 ? undefined : text.indexOf("\n", end)),
  );
  const inner = opens ? lead + unit : lead;
  const insert = opens && closes ? `\n${inner}\n${lead}` : `\n${inner}`;
  const caret = start + 1 + inner.length;
  return { text: text.slice(0, start) + insert + text.slice(end), selectionStart: caret, selectionEnd: caret };
}

/** The 0-based line the caret is on. */
export function lineAt(text: string, offset: number): number {
  let n = 0;
  for (let i = 0; i < offset && i < text.length; i++) if (text[i] === "\n") n++;
  return n;
}
