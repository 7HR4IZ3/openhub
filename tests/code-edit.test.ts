import { describe, expect, test } from "vitest";
import { indent, indentUnit, lineAt, newline, outdent } from "@/lib/code-edit";
import {
  compareUrl,
  formatSection,
  nextSelection,
  parseCompareSpec,
  parsePatch,
  parseSection,
  patchRows,
  slicePatch,
} from "@/lib/source";

describe("indentUnit", () => {
  test("follows the file: tabs, the smallest run of spaces, or two spaces", () => {
    expect(indentUnit("func f() {\n\tx := 1\n\t\treturn\n}")).toBe("\t");
    expect(indentUnit("def f():\n    if x:\n        return")).toBe("    ");
    expect(indentUnit("a {\n  b {\n    c\n  }\n}")).toBe("  ");
    expect(indentUnit("one line")).toBe("  ");
  });
});

describe("indent", () => {
  test("a caret gets one unit", () => {
    expect(indent("ab", 1, 1, "  ")).toEqual({ text: "a  b", selectionStart: 3, selectionEnd: 3 });
  });

  test("a selection over lines indents each, keeping empty lines empty", () => {
    const text = "a\n\nb\nc";
    const out = indent(text, 0, 4, "  ");
    expect(out.text).toBe("  a\n\n  b\nc");
    expect(out.text.slice(out.selectionStart, out.selectionEnd)).toBe("a\n\n  b");
  });

  test("a selection ending at a line's start leaves that line alone", () => {
    expect(indent("a\nb\nc", 0, 2, "\t").text).toBe("\ta\nb\nc");
  });
});

describe("outdent", () => {
  test("removes up to one unit from each line", () => {
    const out = outdent("    a\n  b\nc", 0, 9, "    ");
    expect(out.text).toBe("a\nb\nc");
    expect(out.selectionStart).toBe(0);
  });

  test("a caret line loses one unit and the caret moves with it", () => {
    const out = outdent("x\n    y", 7, 7, "  ");
    expect(out.text).toBe("x\n  y");
    expect(out.selectionStart).toBe(5);
  });

  test("takes off one tab", () => {
    expect(outdent("\t\tz", 3, 3, "\t").text).toBe("\tz");
  });
});

describe("newline", () => {
  test("keeps the line's indentation", () => {
    const out = newline("  a", 3, 3, "  ");
    expect(out.text).toBe("  a\n  ");
    expect(out.selectionStart).toBe(6);
  });

  test("indents one more after an opening bracket or colon", () => {
    expect(newline("if x:", 5, 5, "    ").text).toBe("if x:\n    ");
    expect(newline("  f(", 4, 4, "  ").text).toBe("  f(\n    ");
  });

  test("puts a closing bracket on its own line between a pair", () => {
    const out = newline("fn() {}", 6, 6, "  ");
    expect(out.text).toBe("fn() {\n  \n}");
    expect(out.selectionStart).toBe(9);
  });

  test("replaces a selection", () => {
    expect(newline("abXYcd", 2, 4, "  ").text).toBe("ab\ncd");
  });
});

describe("lineAt", () => {
  test("counts newlines before the caret", () => {
    expect(lineAt("a\nb\nc", 0)).toBe(0);
    expect(lineAt("a\nb\nc", 2)).toBe(1);
    expect(lineAt("a\nb\nc", 5)).toBe(2);
  });
});

describe("nextSelection", () => {
  const mouse = { shift: false, touch: false };
  const touch = { shift: false, touch: true };
  test("a click selects one line; clicking it again clears", () => {
    expect(nextSelection(null, null, 5, mouse)).toEqual({ range: { start: 5, end: 5 }, anchor: 5 });
    expect(nextSelection({ start: 5, end: 5 }, 5, 5, mouse)).toEqual({ range: null, anchor: null });
  });
  test("with a mouse, another click moves the line; Shift extends from the anchor", () => {
    expect(nextSelection({ start: 5, end: 5 }, 5, 9, mouse).range).toEqual({ start: 9, end: 9 });
    expect(nextSelection({ start: 5, end: 5 }, 5, 2, { shift: true, touch: false }).range).toEqual({
      start: 2,
      end: 5,
    });
  });
  test("on a phone, a second tap on another line makes a range, in either direction", () => {
    expect(nextSelection({ start: 5, end: 5 }, 5, 9, touch)).toEqual({ range: { start: 5, end: 9 }, anchor: 5 });
    expect(nextSelection({ start: 5, end: 5 }, 5, 1, touch).range).toEqual({ start: 1, end: 5 });
  });
  test("on a phone, a tap after a range starts again", () => {
    expect(nextSelection({ start: 5, end: 9 }, 5, 7, touch)).toEqual({ range: { start: 7, end: 7 }, anchor: 7 });
  });
  test("Shift with no anchor starts a selection", () => {
    expect(nextSelection(null, null, 3, { shift: true, touch: false }).range).toEqual({ start: 3, end: 3 });
  });
});

describe("compare URLs", () => {
  test("round-trip a base and a head, a fork's included", () => {
    const url = compareUrl("vercel", "ms", "main", "ana:fix/parse");
    expect(url).toBe("/repos/vercel/ms/compare/main...ana%3Afix%2Fparse");
    expect(parseCompareSpec(decodeURIComponent(url.split("/compare/")[1]!))).toEqual({
      base: "main",
      head: "ana:fix/parse",
    });
    expect(parseCompareSpec("v1.0")).toEqual({ base: "v1.0", head: null });
  });
  test("refuse what isn't a comparison", () => {
    expect(parseCompareSpec("a...b...c")).toBeNull();
    expect(parseCompareSpec("...b")).toBeNull();
    expect(parseCompareSpec("a:b...c")).toBeNull();
    expect(parseCompareSpec("a...")).toBeNull();
  });
});

describe("slicePatch", () => {
  const patch = ["@@ -1,4 +1,4 @@", " a", "-b", "+B", " c", " d", "@@ -20,3 +20,4 @@", " x", "+y", " z", " w"].join(
    "\n",
  );
  test("rows count every line but hunk headers", () => {
    expect(patchRows(patch)).toHaveLength(9);
  });
  test("a section inside one hunk gets a fresh header and its own counts", () => {
    expect(slicePatch(patch, { start: 2, end: 4 })).toEqual({
      patch: ["@@ -2,2 +2,2 @@", "-b", "+B", " c"].join("\n"),
      additions: 1,
      deletions: 1,
    });
  });
  test("a section across hunks keeps both, each with its own header", () => {
    const out = slicePatch(patch, { start: 4, end: 7 })!;
    expect(out.patch).toBe(["@@ -3,2 +3,2 @@", " c", " d", "@@ -20,1 +20,2 @@", " x", "+y"].join("\n"));
    expect(out.additions).toBe(1);
    // Its numbers match the full diff's.
    expect(parsePatch(out.patch).find((l) => l.kind === "add")).toMatchObject({ newLine: 21 });
  });
  test("a section without an added or removed line, or outside the patch, is refused", () => {
    expect(slicePatch(patch, { start: 4, end: 6 })).toBeNull();
    expect(slicePatch(patch, { start: 8, end: 12 })).toBeNull();
  });
  test("sections round-trip through the address", () => {
    expect(parseSection(formatSection({ start: 3, end: 9 }))).toEqual({ start: 3, end: 9 });
    expect(parseSection("7")).toEqual({ start: 7, end: 7 });
    expect(parseSection("0-3")).toBeNull();
    expect(parseSection("x")).toBeNull();
  });
});
