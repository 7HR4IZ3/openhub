import { describe, expect, it } from "vitest";
import { badgeMarkdown, badgeMessage, badgeSvg, textWidth } from "@/lib/badge";
import { swapTarget } from "@/lib/source";

describe("README badge", () => {
  it("says discuss, a count, or not found", () => {
    expect(badgeMessage({ kind: "posts", posts: 0 })).toBe("discuss");
    expect(badgeMessage({ kind: "posts", posts: 1 })).toBe("1 post");
    expect(badgeMessage({ kind: "posts", posts: 42 })).toBe("42 posts");
    expect(badgeMessage({ kind: "posts", posts: 100 })).toBe("100+ posts");
    expect(badgeMessage({ kind: "not_found" })).toBe("not found");
  });

  it("draws a sized SVG with its words as the accessible name", () => {
    const svg = badgeSvg({ kind: "posts", posts: 7 });
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
    expect(svg).toContain('aria-label="OpenHub: 7 posts"');
    expect(svg).toContain("#f2c14e");
    const width = Number(svg.match(/width="([\d.]+)"/)![1]);
    expect(width).toBeCloseTo(6 + 14 + 4 + textWidth("OpenHub") + 6 + 6 + textWidth("7 posts") + 6);
    const missing = badgeSvg({ kind: "not_found" });
    expect(missing).toContain("not found");
    expect(missing).not.toContain('fill="#f2c14e"/></g>');
    // No script, links or outside resources.
    for (const s of [svg, missing]) expect(s).not.toMatch(/<script|href=|url\((?!#r\))/);
  });

  it("measures wide letters wider than narrow ones", () => {
    expect(textWidth("mmm")).toBeGreaterThan(textWidth("iii"));
    expect(textWidth("")).toBe(0);
  });

  it("builds the README Markdown", () => {
    expect(badgeMarkdown("https://openhub.dev", "ana", "tempo")).toBe(
      "[![Discuss on OpenHub](https://openhub.dev/badge/ana/tempo)](https://openhub.dev/repos/ana/tempo)",
    );
  });

  it("keeps /badge out of the GitHub link swap", () => {
    expect(swapTarget("/badge/x")).toBeNull();
  });
});
