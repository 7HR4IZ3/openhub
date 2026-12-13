import { describe, expect, test } from "vitest";
import { indent, indentUnit, lineAt, newline, outdent } from "@/lib/code-edit";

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
