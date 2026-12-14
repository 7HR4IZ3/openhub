import { describe, expect, test } from "vitest";
import { linkLinesUrl, stepLinesUrl } from "@/components/collections/step-code";
import { parseTourPick } from "@/components/tours/pick";
import { dropBefore, isSameSpot, moveBefore } from "@/lib/source";
import { parseStepLink } from "@/lib/tours";

const SHA = "a".repeat(40);

describe("dragging a step", () => {
  // Rows 100px tall from the top of the page: middles at 50, 150, 250, 350.
  const middles = [50, 150, 250, 350];

  test("lands before the first row whose middle is below the pointer", () => {
    expect(dropBefore(middles, 20, 2)).toBe(0);
    expect(dropBefore(middles, 120, 3)).toBe(1);
    expect(dropBefore(middles, 300, 0)).toBe(3);
    expect(dropBefore(middles, 400, 1)).toBeNull();
    // The dragged row itself is never the target.
    expect(dropBefore(middles, 140, 1)).toBe(2);
  });

  test("dropping where it already is moves nothing", () => {
    expect(isSameSpot(1, 1, 4)).toBe(true);
    expect(isSameSpot(1, 2, 4)).toBe(true);
    expect(isSameSpot(3, null, 4)).toBe(true);
    expect(isSameSpot(1, 0, 4)).toBe(false);
    expect(isSameSpot(1, 3, 4)).toBe(false);
    expect(isSameSpot(1, null, 4)).toBe(false);
  });

  test("a move shows at once, before the server has it", () => {
    const list = ["a", "b", "c", "d"];
    const id = (x: string) => x;
    expect(moveBefore(list, "d", "b", id)).toEqual(["a", "d", "b", "c"]);
    expect(moveBefore(list, "a", null, id)).toEqual(["b", "c", "d", "a"]);
    expect(moveBefore(list, "b", "d", id)).toEqual(["a", "c", "b", "d"]);
    // Unknown items, or moving before itself, leave the list alone.
    expect(moveBefore(list, "x", "b", id)).toEqual(list);
    expect(moveBefore(list, "b", "b", id)).toEqual(list);
    expect(moveBefore(list, "b", "x", id)).toEqual(list);
  });
});

describe("picking lines in the reader", () => {
  test("reads the remembered tour, and nothing else", () => {
    expect(parseTourPick(JSON.stringify({ home: "/u/ana/c/lua", title: "Lua", repo: "lua/lua" }))).toEqual({
      home: "/u/ana/c/lua",
      title: "Lua",
      repo: "lua/lua",
    });
    expect(parseTourPick(JSON.stringify({ home: "/u/ana/c/lua", title: "Lua" }))).toMatchObject({ repo: null });
    // Only a tour's page on this site to return to.
    expect(parseTourPick(JSON.stringify({ home: "https://evil.example/u/x", title: "x" }))).toBeNull();
    expect(parseTourPick("{")).toBeNull();
    expect(parseTourPick(null)).toBeNull();
  });

  test("the reader's link for a selection reads back as a step", () => {
    expect(parseStepLink(`/repos/lua/lua/blob/${SHA}/src/lvm.c#L10-L20`)).toEqual({
      owner: "lua",
      repo: "lua",
      ref: SHA,
      path: "src/lvm.c",
      range: { start: 10, end: 20 },
    });
  });
});

describe("step lines addresses", () => {
  test("a step asks at its commit", () => {
    expect(
      stepLinesUrl({ owner: "lua", repo: "lua", commitSha: SHA, path: "src/a b.c", startLine: 3, endLine: 9 }),
    ).toBe(`/api/repos/lua/lua/lines?path=src%2Fa+b.c&sha=${SHA}&start=3&end=9`);
    expect(
      stepLinesUrl({ owner: "lua", repo: "lua", commitSha: SHA, path: "a.c", startLine: null, endLine: null }),
    ).toBe(`/api/repos/lua/lua/lines?path=a.c&sha=${SHA}`);
  });

  test("a pasted link asks at its branch, or its commit when pinned", () => {
    const branch = parseStepLink("https://github.com/lua/lua/blob/master/src/lvm.c#L5-L8")!;
    expect(linkLinesUrl(branch)).toBe("/api/repos/lua/lua/lines?path=src%2Flvm.c&ref=master&start=5&end=8");
    const pinned = parseStepLink(`https://github.com/lua/lua/blob/${SHA}/src/lvm.c`)!;
    expect(linkLinesUrl(pinned)).toBe(`/api/repos/lua/lua/lines?path=src%2Flvm.c&sha=${SHA}`);
  });
});
