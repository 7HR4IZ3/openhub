import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/convex/_generated/api";
import { diffLines } from "@/lib/source";
import { asUser, lines, makeUser, ref, setup, stubGitHub } from "./helpers";

describe("diffLines", () => {
  it("keeps shared lines and marks the rest", () => {
    expect(diffLines("a\nb\nc", "a\nB\nc\nd")).toEqual([
      { kind: "same", text: "a" },
      { kind: "del", text: "b" },
      { kind: "add", text: "B" },
      { kind: "same", text: "c" },
      { kind: "add", text: "d" },
    ]);
    expect(diffLines("x", "x")).toEqual([{ kind: "same", text: "x" }]);
    expect(diffLines("a\nb", "b")).toEqual([
      { kind: "del", text: "a" },
      { kind: "same", text: "b" },
    ]);
  });
});

describe("suggested changes", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    stubGitHub({ "acme/lib/src/a.ts": lines(40) });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const publish = (t: ReturnType<typeof setup>, as: Parameters<typeof asUser>[1], proposed: string) =>
    asUser(t, as).action(api.posts.publish, {
      body: "Maybe this?",
      sources: [{ ...ref("src/a.ts", 2, 3), proposed }],
      replyToId: null,
      quoteOfId: null,
    });

  it("stores the fetched original next to the proposal", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const postId = await publish(t, ana, "line 2\nline three\r\n");
    const source = (await t.query(api.posts.get, { postId }))!.sources[0]!;
    expect(source.code).toBe("line 2\nline 3");
    expect(source.proposed).toBe("line 2\nline three");
  });

  it("checks the proposal's size and that it changes something", async () => {
    const t = setup();
    const ana = await makeUser(t);
    await expect(publish(t, ana, "line 2\nline 3\n")).rejects.toThrow(/doesn't change anything/);
    await expect(publish(t, ana, Array.from({ length: 201 }, () => "x").join("\n"))).rejects.toThrow(/at most 200/);
    await expect(publish(t, ana, "x".repeat(12_001))).rejects.toThrow(/at most 200 lines and 12,000/);
  });

  it("keeps the library to repository code", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const ben = await makeUser(t);
    const postId = await publish(t, ana, "line two");
    const snippetId = await asUser(t, ben).mutation(api.snippets.fork, { postId, sourceIndex: 0 });
    const snippet = await t.run((ctx) => ctx.db.get(snippetId));
    expect(snippet!.source.code).toBe("line 2\nline 3");
    expect(snippet!.source.proposed).toBeUndefined();
  });
});
