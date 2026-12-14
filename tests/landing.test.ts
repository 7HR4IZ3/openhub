import { describe, expect, it } from "vitest";
import {
  describeSwap,
  homeRoute,
  morphFrame,
  spellCalendar,
  splitGitHubLink,
  tokenize,
  tokenizeLine,
} from "@/lib/landing";
import { swapTarget } from "@/lib/source";

describe("homeRoute", () => {
  it("checks a visitor at / without the browse cookie", () => {
    expect(homeRoute({ path: "/", browse: false, hasCookie: false })).toBe("check");
  });
  it("lets a visitor with the cookie through to the feed", () => {
    expect(homeRoute({ path: "/", browse: false, hasCookie: true })).toBe("pass");
  });
  it("remembers ?browse, cookie or not", () => {
    expect(homeRoute({ path: "/", browse: true, hasCookie: false })).toBe("remember");
    expect(homeRoute({ path: "/", browse: true, hasCookie: true })).toBe("remember");
  });
  it("never touches other paths", () => {
    expect(homeRoute({ path: "/explore", browse: true, hasCookie: false })).toBe("pass");
    expect(homeRoute({ path: "/welcome", browse: false, hasCookie: false })).toBe("pass");
  });
});

describe("tokenize", () => {
  const kinds = (line: string) => tokenizeLine(line).tokens.map((t) => `${t.kind}:${t.text}`);

  it("colours TypeScript", () => {
    expect(kinds('const n = parse("1h");')).toEqual([
      "kw:const",
      "plain: n = ",
      "fn:parse",
      "plain:(",
      'str:"1h"',
      "plain:);",
    ]);
  });
  it("reads C: types, hex numbers with no suffix confusion, and line comments", () => {
    expect(kinds("\ti  = 0x5f3759df - ( i >> 1 );   // what the fuck?")).toEqual([
      "plain:\ti  = ",
      "num:0x5f3759df",
      "plain: - ( i >> ",
      "num:1",
      "plain: );   ",
      "com:// what the fuck?",
    ]);
    expect(kinds("\tconst float threehalfs = 1.5F;")).toContain("num:1.5F");
    expect(kinds("float Q_rsqrt( float number )")[0]).toBe("kw:float");
  });
  it("treats a leading # as a directive", () => {
    expect(kinds("#ifndef Q3_VM")).toEqual(["kw:#ifndef", "plain: ", "ty:Q3_VM"]);
    expect(kinds("x = a #b")).not.toContain("kw:#b");
  });
  it("carries block comments across lines", () => {
    const lines = tokenize("/**\n * a\n */\nconst x = 1;");
    expect(lines.slice(0, 3).every((l) => l.every((t) => t.kind === "com"))).toBe(true);
    expect(lines[3]?.[0]).toEqual({ kind: "kw", text: "const" });
  });
  it("finds regex literals after = but not division", () => {
    expect(kinds("const P = /^a+$/i;")).toContain("re:/^a+$/i");
    expect(kinds("x = a / b / c").some((k) => k.startsWith("re:"))).toBe(false);
  });
});

describe("spellCalendar", () => {
  it("draws a 7-row grid with the word in the middle", () => {
    const cells = spellCalendar("READ", 27);
    expect(cells).toHaveLength(27 * 7);
    const lit = cells.filter((c) => c.glyph);
    // 18 pixels in each of R, E, A and D.
    expect(lit).toHaveLength(72);
    expect(Math.min(...lit.map((c) => c.col))).toBe(2);
    expect(Math.max(...lit.map((c) => c.col))).toBe(24);
  });
  it("is the same on every run", () => {
    expect(spellCalendar("OPENHUB", 53)).toEqual(spellCalendar("OPENHUB", 53));
  });
  it("refuses a word that doesn't fit or a letter it can't draw", () => {
    expect(() => spellCalendar("OPENHUB", 40)).toThrow();
    expect(() => spellCalendar("XYZ", 53)).toThrow();
  });
});

describe("morphFrame", () => {
  it("starts at one word and ends at the other", () => {
    expect(morphFrame("github.com", "openhub.dev", 0)).toBe("github.com");
    expect(morphFrame("github.com", "openhub.dev", 1)).toBe("openhub.dev");
  });
  it("settles left to right", () => {
    const mid = morphFrame("aaaaaaaaaa", "bbbbbbbbbb", 0.55, 3);
    expect(mid.startsWith("b")).toBe(true);
    expect(mid.endsWith("a")).toBe(false);
    expect(mid).toHaveLength(10);
  });
  it("draws the same frame for the same tick", () => {
    expect(morphFrame("github.com", "openhub", 0.4, 9)).toBe(morphFrame("github.com", "openhub", 0.4, 9));
  });
});

describe("splitGitHubLink and describeSwap", () => {
  it("splits a GitHub link around its host", () => {
    expect(splitGitHubLink("https://github.com/ana/tempo/blob/main/src/parse.ts#L14-L18")).toEqual({
      before: "https://",
      host: "github.com",
      rest: "/ana/tempo/blob/main/src/parse.ts#L14-L18",
    });
    expect(splitGitHubLink("  github.com/ana  ")?.rest).toBe("/ana");
    expect(splitGitHubLink("https://gitlab.com/ana/tempo")).toBeNull();
    expect(splitGitHubLink("github.com")).toBeNull();
  });
  it("names where each kind of link lands", () => {
    expect(describeSwap(swapTarget("/ana/tempo/blob/main/src/parse.ts"))).toBe("The reader, at that file");
    expect(describeSwap(swapTarget("/ana/tempo/tree/main/src"))).toBe("The reader, at that folder");
    expect(describeSwap(swapTarget("/ana/tempo/tree/main"))).toBe("The reader, at that branch");
    expect(describeSwap(swapTarget("/ana"))).toBe("The owner's page");
    expect(describeSwap(swapTarget("/ana/tempo"))).toBe("The repository");
    expect(describeSwap(swapTarget("/ana/tempo/commit/7d3c9a4f00000000000000000000000000000000"))).toBe(
      "Write, with the change attached",
    );
    expect(describeSwap(swapTarget("/welcome"))).toBe("Not a page OpenHub can open");
  });
});
