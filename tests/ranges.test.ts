import { afterEach, beforeEach, describe, expect, it, test, vi } from "vitest";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { withGaps } from "@/lib/code-image";
import {
  formatLineHashes,
  formatRangesLabel,
  formatSourceParam,
  MAX_RANGES,
  normalizeRanges,
  parseLineHashes,
  parseSourceParam,
  rangeLines,
  rangesOf,
  rangesProblem,
  segmentsOf,
  tapRanges,
  totalLines,
} from "@/lib/source";
import { asUser, drain, getPost, lines, makeUser, ref, setup, SHA, stubGitHub, type T } from "./helpers";

const r = (start: number, end: number) => ({ start, end });

describe("ranges", () => {
  test("normalize sorts and merges touching ranges", () => {
    expect(normalizeRanges([r(15, 19), r(4, 7), r(8, 9), r(30, 30)])).toEqual([r(4, 9), r(15, 19), r(30, 30)]);
  });

  test("hashes carry every range", () => {
    expect(parseLineHashes("#L15-L19,L4-L7")).toEqual([r(4, 7), r(15, 19)]);
    expect(parseLineHashes("#L4")).toEqual([r(4, 4)]);
    expect(parseLineHashes("#L4,nope")).toBeNull();
    expect(formatLineHashes([r(4, 7), r(15, 15)])).toBe("L4-L7,L15");
  });

  test("labels and line counts", () => {
    expect(formatRangesLabel([r(4, 7), r(15, 19)])).toBe("lines 4–7, 15–19");
    expect(formatRangesLabel([r(4, 4)])).toBe("line 4");
    expect(rangeLines([r(4, 7), r(15, 19)])).toBe(9);
    expect(
      totalLines([
        { startLine: 4, endLine: 19, ranges: [r(4, 7), r(15, 19)] },
        { startLine: 1, endLine: 2 },
      ]),
    ).toBe(11);
  });

  test("rangesProblem wants 2 to MAX_RANGES sorted ranges with lines between them", () => {
    expect(rangesProblem([r(4, 7), r(15, 19)])).toBeNull();
    expect(rangesProblem([r(4, 7)])).not.toBeNull();
    expect(rangesProblem([r(4, 7), r(8, 9)])).toMatch(/lines between/);
    expect(rangesProblem([r(15, 19), r(4, 7)])).toMatch(/in order/);
    expect(rangesProblem([r(0, 7), r(15, 19)])).toBe("Invalid line range.");
    const many = Array.from({ length: MAX_RANGES + 1 }, (_, i) => r(i * 3 + 1, i * 3 + 1));
    expect(rangesProblem(many)).toMatch(/at most/);
    expect(rangesProblem([r(1, 100), r(200, 400)])).toMatch(/Select at most/);
  });

  test("an excerpt splits back into its ranges", () => {
    const one = { startLine: 4, endLine: 6, code: "a\nb\nc" };
    expect(rangesOf(one)).toEqual([r(4, 6)]);
    expect(segmentsOf(one)).toEqual([{ start: 4, end: 6, code: "a\nb\nc" }]);
    const two = { startLine: 4, endLine: 16, code: "a\nb\nc\nd\ne", ranges: [r(4, 6), r(15, 16)] };
    expect(segmentsOf(two)).toEqual([
      { start: 4, end: 6, code: "a\nb\nc" },
      { start: 15, end: 16, code: "d\ne" },
    ]);
  });

  test("taps: start a range, end it, add another, remove one", () => {
    let s = tapRanges([], null, 4);
    expect(s).toEqual({ ranges: [r(4, 4)], anchor: 4 });
    s = tapRanges(s.ranges, s.anchor, 7);
    expect(s).toEqual({ ranges: [r(4, 7)], anchor: null });
    s = tapRanges(s.ranges, s.anchor, 19);
    expect(s).toEqual({ ranges: [r(4, 7), r(19, 19)], anchor: 19 });
    s = tapRanges(s.ranges, s.anchor, 15);
    expect(s).toEqual({ ranges: [r(4, 7), r(15, 19)], anchor: null });
    // A tap inside a finished range removes it.
    expect(tapRanges(s.ranges, null, 5)).toEqual({ ranges: [r(15, 19)], anchor: null });
    // Shift extends the last range.
    expect(tapRanges(s.ranges, null, 22, true)).toEqual({ ranges: [r(4, 7), r(15, 22)], anchor: null });
  });

  test("Write's address carries the ranges and refuses bad ones", () => {
    const param = {
      owner: "a",
      repo: "b",
      sha: SHA,
      ref: "main",
      path: "src/x.ts",
      start: 4,
      end: 19,
      ranges: [r(4, 7), r(15, 19)],
    };
    const text = formatSourceParam(param);
    expect(text).toBe(`a|b|${SHA}|main|src/x.ts|4-7,15-19|19`);
    expect(parseSourceParam(text)).toEqual(param);
    expect(parseSourceParam(`a|b|${SHA}|main|src/x.ts|4-7,15-19|20`)).toBeNull();
    expect(parseSourceParam(`a|b|${SHA}|main|src/x.ts|4-7,6-19|19`)).toBeNull();
    expect(parseSourceParam(`a|b|${SHA}|main|src/x.ts|4-7,x|19`)).toBeNull();
  });

  test("a code image numbers each range, with a gap row between", () => {
    expect(withGaps(["a", "b", "c"], [r(4, 5), r(9, 9)], "…")).toEqual({
      lines: ["a", "b", "…", "c"],
      numbers: [4, 5, null, 9],
    });
  });
});

describe("publishing several ranges", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    stubGitHub({ "acme/lib/src/a.ts": lines(40) });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  async function publish(t: T, userId: Id<"users">, source: ReturnType<typeof ref> & { ranges?: unknown }) {
    const id = await asUser(t, userId).action(api.posts.publish, {
      body: "Look",
      sources: [source as ReturnType<typeof ref>],
      replyToId: null,
      quoteOfId: null,
    });
    await drain(t);
    return id;
  }

  it("fetches only the chosen lines and marks each range in the reader", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const id = await publish(t, ana, { ...ref("src/a.ts", 4, 19), ranges: [r(4, 7), r(15, 19)] });
    const post = await getPost(t, id);
    const s = post!.sources![0]!;
    expect(s.ranges).toEqual([r(4, 7), r(15, 19)]);
    expect(s.code.split("\n")).toEqual([4, 5, 6, 7, 15, 16, 17, 18, 19].map((n) => `line ${n}`));
    const file = await t.query(api.codeRefs.forFile, { owner: "acme", repo: "lib", path: "src/a.ts", sha: SHA });
    expect(file.marks.map((m) => [m.startLine, m.endLine])).toEqual([
      [4, 7],
      [15, 19],
    ]);
  });

  it("anchors line comments inside a range, not in the gap", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const id = await publish(t, ana, { ...ref("src/a.ts", 4, 19), ranges: [r(4, 7), r(15, 19)] });
    const as = asUser(t, ana);
    await as.mutation(api.posts.reply, {
      postId: id,
      body: "Here",
      anchor: { sourceIndex: 0, startLine: 15, endLine: 16 },
    });
    await expect(
      as.mutation(api.posts.reply, { postId: id, body: "Gap", anchor: { sourceIndex: 0, startLine: 9, endLine: 9 } }),
    ).rejects.toThrow(/aren't in the post's code/);
  });

  it("refuses ranges that don't match the span, or a suggested change", async () => {
    const t = setup();
    const ana = await makeUser(t);
    await expect(publish(t, ana, { ...ref("src/a.ts", 4, 20), ranges: [r(4, 7), r(15, 19)] })).rejects.toThrow();
    await expect(publish(t, ana, { ...ref("src/a.ts", 4, 19), ranges: [r(4, 7), r(6, 19)] })).rejects.toThrow();
    await expect(
      publish(t, ana, { ...ref("src/a.ts", 4, 19), ranges: [r(4, 7), r(15, 19)], proposed: "x" } as never),
    ).rejects.toThrow();
  });
});
