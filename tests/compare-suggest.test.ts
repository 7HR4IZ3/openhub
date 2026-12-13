import { describe, expect, it } from "vitest";
import { compareHeadTarget, rankRefs, type RefName } from "@/lib/source";

const refs: RefName[] = [
  { name: "feature/main-menu", tag: false },
  { name: "main", tag: false },
  { name: "release", tag: false },
  { name: "v1.0.0", tag: true },
  { name: "v2.0.0", tag: true },
  { name: "dev", tag: false },
];

describe("rankRefs", () => {
  it("leads with the default branch, then branches before tags", () => {
    expect(rankRefs(refs, "", "main").map((r) => r.name)).toEqual([
      "main",
      "feature/main-menu",
      "release",
      "dev",
      "v1.0.0",
      "v2.0.0",
    ]);
  });

  it("ranks exact over prefix over contains, ignoring case", () => {
    expect(rankRefs(refs, "MAIN", "main").map((r) => r.name)).toEqual(["main", "feature/main-menu"]);
    expect(rankRefs(refs, "v", null).map((r) => r.name)).toEqual(["v1.0.0", "v2.0.0", "dev"]);
    expect(rankRefs(refs, "zzz", "main")).toEqual([]);
    expect(rankRefs(refs, "", "main", 2)).toHaveLength(2);
  });
});

describe("compareHeadTarget", () => {
  const repo = { owner: "acme", repo: "lib" };
  it("reads the repository or a fork before a colon", () => {
    expect(compareHeadTarget("fea", repo)).toEqual({ owner: "acme", repo: "lib", prefix: "", typed: "fea" });
    expect(compareHeadTarget("ana:fix", repo)).toEqual({ owner: "ana", repo: "lib", prefix: "ana:", typed: "fix" });
    expect(compareHeadTarget("ana:lib-fork:f", repo)).toEqual({
      owner: "ana",
      repo: "lib-fork",
      prefix: "ana:lib-fork:",
      typed: "f",
    });
    expect(compareHeadTarget("bad owner:x", repo)).toBeNull();
    expect(compareHeadTarget("a:b:c:d", repo)).toBeNull();
  });
});
