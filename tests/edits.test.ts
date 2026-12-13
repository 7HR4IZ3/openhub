import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { EDIT_WINDOW_MS, MAX_EDITS } from "@/lib/source";
import { asUser, makeUser, page, setup, type T } from "./helpers";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

async function mentions(t: T, userId: Id<"users">) {
  return (await asUser(t, userId).query(api.notifications.list, { mentions: true, paginationOpts: page })).page;
}

describe("editing a post", () => {
  it("changes the text, keeps the earlier one, and shows it as edited", async () => {
    const t = setup();
    const ana = await makeUser(t, { login: "ana" });
    const postId = await asUser(t, ana).mutation(api.posts.createText, { body: "Frist" });
    await asUser(t, ana).mutation(api.posts.edit, { postId, body: "First, about parsers" });

    const view = await t.query(api.posts.get, { postId });
    expect(view?.body).toBe("First, about parsers");
    expect(view?.editedAt).not.toBeNull();
    expect(await t.query(api.posts.edits, { postId })).toEqual([{ body: "Frist", at: expect.any(Number) }]);
    const found = await t.query(api.search.posts, { q: "parsers", paginationOpts: page });
    expect(found.page.map((p) => p._id)).toEqual([postId]);
  });

  it("refuses other people, late edits, removed posts and too many edits", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const ben = await makeUser(t);
    const postId = await asUser(t, ana).mutation(api.posts.createText, { body: "v0" });
    await expect(asUser(t, ben).mutation(api.posts.edit, { postId, body: "mine" })).rejects.toThrow(/your own/);

    for (let i = 1; i <= MAX_EDITS; i++) await asUser(t, ana).mutation(api.posts.edit, { postId, body: `v${i}` });
    await expect(asUser(t, ana).mutation(api.posts.edit, { postId, body: "again" })).rejects.toThrow(/edited 5 times/);
    expect(await t.query(api.posts.edits, { postId })).toHaveLength(MAX_EDITS);

    const late = await asUser(t, ana).mutation(api.posts.createText, { body: "late" });
    vi.advanceTimersByTime(EDIT_WINDOW_MS + 1000);
    await expect(asUser(t, ana).mutation(api.posts.edit, { postId: late, body: "later" })).rejects.toThrow(
      /10 minutes/,
    );

    const gone = await asUser(t, ana).mutation(api.posts.createText, { body: "gone" });
    await t.run((ctx) => ctx.db.patch(gone, { removedAt: Date.now(), removedReason: "moderator" }));
    await expect(asUser(t, ana).mutation(api.posts.edit, { postId: gone, body: "back" })).rejects.toThrow(
      /isn't available/,
    );
  });

  it("notifies only people mentioned for the first time", async () => {
    const t = setup();
    const ana = await makeUser(t, { login: "ana" });
    const ben = await makeUser(t, { login: "ben" });
    const cy = await makeUser(t, { login: "cy" });
    const postId = await asUser(t, ana).mutation(api.posts.createText, { body: "Hi @ben" });
    expect(await mentions(t, ben)).toHaveLength(1);

    await asUser(t, ana).mutation(api.posts.edit, { postId, body: "Hi @ben and @cy" });
    expect(await mentions(t, ben)).toHaveLength(1);
    expect(await mentions(t, cy)).toHaveLength(1);
  });
});
