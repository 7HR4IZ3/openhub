import { describe, expect, it } from "vitest";
import { rankPaths } from "@/lib/source";

const PATHS = [
  "README.md",
  "src/index.ts",
  "src/parse.ts",
  "src/parse/units.ts",
  "tests/parse.test.ts",
  "docs/parsing-guide.md",
  "packages/core/src/lib/index.ts",
  "Cargo.toml",
];

describe("rankPaths", () => {
  it("puts exact and leading file-name matches first", () => {
    expect(rankPaths(PATHS, "parse.ts")[0]).toBe("src/parse.ts");
    expect(rankPaths(PATHS, "parse").slice(0, 2)).toEqual(["src/parse.ts", "tests/parse.test.ts"]);
    expect(rankPaths(PATHS, "INDEX")[0]).toBe("src/index.ts");
  });

  it("matches folders and subsequences after names", () => {
    const r = rankPaths(PATHS, "units");
    expect(r[0]).toBe("src/parse/units.ts");
    expect(rankPaths(PATHS, "core/lib")[0]).toBe("packages/core/src/lib/index.ts");
    expect(rankPaths(PATHS, "pcl")).toContain("packages/core/src/lib/index.ts");
    expect(rankPaths(PATHS, "zzz")).toEqual([]);
  });

  it("ignores spaces and lists the shallowest files with no query", () => {
    expect(rankPaths(PATHS, " src parse ")[0]).toBe("src/parse.ts");
    expect(rankPaths(PATHS, "", 3)).toEqual(["Cargo.toml", "README.md", "docs/parsing-guide.md"]);
  });

  it("caps the results", () => {
    const many = Array.from({ length: 200 }, (_, i) => `f${i}.ts`);
    expect(rankPaths(many, "f", 50)).toHaveLength(50);
  });
});
