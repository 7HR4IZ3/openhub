import { describe, expect, it } from "vitest";
import {
  clipSpans,
  CODE_IMAGE_LINE_HEIGHT,
  CODE_IMAGE_MAX_LINES,
  codeImageFilename,
  codeImageHeight,
  codeImageRows,
  plainSpans,
} from "@/lib/code-image";

describe("code images", () => {
  it("keeps short lines and their colours", () => {
    const line = [
      { text: "let", color: "#d73a49" },
      { text: " x = 1;", color: null },
    ];
    expect(clipSpans(line, 20)).toEqual(line);
  });

  it("cuts long lines across spans, ending in an ellipsis", () => {
    const line = [
      { text: "abcdef", color: "#111" },
      { text: "ghijkl", color: "#222" },
    ];
    expect(clipSpans(line, 8)).toEqual([
      { text: "abcdef", color: "#111" },
      { text: "g", color: "#222" },
      { text: "…", color: null },
    ]);
  });

  it("expands tabs before measuring", () => {
    expect(clipSpans([{ text: "\tx", color: null }], 10)).toEqual([{ text: "  x", color: null }]);
    expect(clipSpans([{ text: "\t\t\tx", color: null }], 4)).toEqual([
      { text: "   ", color: null },
      { text: "…", color: null },
    ]);
  });

  it("caps the rows and counts the rest", () => {
    const lines = plainSpans(Array.from({ length: 75 }, (_, i) => `line ${i}`).join("\n") + "\n");
    expect(lines).toHaveLength(75);
    const { rows, more } = codeImageRows(lines);
    expect(rows).toHaveLength(CODE_IMAGE_MAX_LINES);
    expect(more).toBe(15);
    expect(codeImageRows(plainSpans("a\nb")).more).toBe(0);
  });

  it("grows with the lines, one more row when cut", () => {
    expect(codeImageHeight(11, false) - codeImageHeight(10, false)).toBe(CODE_IMAGE_LINE_HEIGHT);
    expect(codeImageHeight(500, true)).toBe(codeImageHeight(CODE_IMAGE_MAX_LINES, false) + CODE_IMAGE_LINE_HEIGHT);
    expect(codeImageHeight(0, false)).toBe(codeImageHeight(1, false));
  });

  it("names the file after the path and lines", () => {
    expect(codeImageFilename("tokio/src/lib.rs", 10, 20)).toBe("lib.rs-L10-20.png");
    expect(codeImageFilename("a b/c d.ts", 3, 3)).toBe("c_d.ts-L3.png");
  });
});
