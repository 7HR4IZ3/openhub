import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { MAX_FOLDERS } from "@/lib/source";
import { asUser, drain, makePost, makeUser, page, setup, type T } from "./helpers";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

async function save(t: T, userId: Id<"users">, postId: Id<"posts">) {
  await asUser(t, userId).mutation(api.social.setBookmark, { postId, saved: true });
}

async function counts(t: T, userId: Id<"users">) {
  const rows = await asUser(t, userId).query(api.bookmarks.folders, {});
  return Object.fromEntries(rows.map((f) => [f.name, f.count]));
}

describe("bookmark folders", () => {
  it("creates, renames and orders folders, refusing duplicates and long names", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const as = asUser(t, ana);
    const b = await as.mutation(api.bookmarks.createFolder, { name: "  Rust   tips " });
    await as.mutation(api.bookmarks.createFolder, { name: "Async" });
    expect((await as.query(api.bookmarks.folders, {})).map((f) => f.name)).toEqual(["Async", "Rust tips"]);
    await expect(as.mutation(api.bookmarks.createFolder, { name: "rust TIPS" })).rejects.toThrow("already have");
    await expect(as.mutation(api.bookmarks.createFolder, { name: "x".repeat(41) })).rejects.toThrow("at most 40");
    await expect(as.mutation(api.bookmarks.createFolder, { name: "   " })).rejects.toThrow("Give the folder");
    await as.mutation(api.bookmarks.renameFolder, { folderId: b, name: "Rust" });
    await as.mutation(api.bookmarks.renameFolder, { folderId: b, name: "rust" });
    await expect(as.mutation(api.bookmarks.renameFolder, { folderId: b, name: "async" })).rejects.toThrow(
      "already have",
    );
    expect((await as.query(api.bookmarks.folders, {})).map((f) => f.name)).toEqual(["Async", "rust"]);
  });

  it(`stops at ${MAX_FOLDERS} folders`, async () => {
    const t = setup();
    const ana = await makeUser(t);
    const as = asUser(t, ana);
    for (let i = 0; i < MAX_FOLDERS; i++) await as.mutation(api.bookmarks.createFolder, { name: `F${i}` });
    await expect(as.mutation(api.bookmarks.createFolder, { name: "One more" })).rejects.toThrow("at most 50");
  });

  it("keeps folder counts as bookmarks move and go", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const ben = await makeUser(t);
    const as = asUser(t, ana);
    const p1 = await makePost(t, ben);
    const p2 = await makePost(t, ben);
    const a = await as.mutation(api.bookmarks.createFolder, { name: "A" });
    const b = await as.mutation(api.bookmarks.createFolder, { name: "B" });
    await expect(as.mutation(api.bookmarks.move, { postId: p1, folderId: a })).rejects.toThrow("Bookmark the post");
    await save(t, ana, p1);
    await save(t, ana, p2);
    await as.mutation(api.bookmarks.move, { postId: p1, folderId: a });
    await as.mutation(api.bookmarks.move, { postId: p2, folderId: a });
    expect(await counts(t, ana)).toEqual({ A: 2, B: 0 });
    await as.mutation(api.bookmarks.move, { postId: p2, folderId: b });
    await as.mutation(api.bookmarks.move, { postId: p2, folderId: b });
    expect(await counts(t, ana)).toEqual({ A: 1, B: 1 });
    expect(await as.query(api.bookmarks.folderOf, { postId: p2 })).toBe(b);
    const inA = await as.query(api.bookmarks.inFolder, { folderId: a, paginationOpts: page });
    expect(inA.page.map((p) => p._id)).toEqual([p1]);
    await as.mutation(api.bookmarks.move, { postId: p1, folderId: null });
    await as.mutation(api.social.setBookmark, { postId: p2, saved: false });
    expect(await counts(t, ana)).toEqual({ A: 0, B: 0 });
    // All bookmarks still lists the unfiled one.
    const all = await as.query(api.social.bookmarks, { paginationOpts: page });
    expect(all.page.map((p) => p._id)).toEqual([p1]);
  });

  it("deleting a folder keeps its bookmarks", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const ben = await makeUser(t);
    const as = asUser(t, ana);
    const a = await as.mutation(api.bookmarks.createFolder, { name: "A" });
    const posts: Id<"posts">[] = [];
    for (let i = 0; i < 3; i++) {
      const p = await makePost(t, ben);
      posts.push(p);
      await save(t, ana, p);
      await as.mutation(api.bookmarks.move, { postId: p, folderId: a });
    }
    await as.mutation(api.bookmarks.deleteFolder, { folderId: a });
    await drain(t);
    expect(await as.query(api.bookmarks.folders, {})).toEqual([]);
    const all = await as.query(api.social.bookmarks, { paginationOpts: page });
    expect(all.page).toHaveLength(3);
    for (const p of posts) expect(await as.query(api.bookmarks.folderOf, { postId: p })).toBeNull();
  });

  it("refuses another person's folder", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const ben = await makeUser(t);
    const p = await makePost(t, ana);
    const anas = await asUser(t, ana).mutation(api.bookmarks.createFolder, { name: "Mine" });
    await save(t, ben, p);
    const bens = asUser(t, ben);
    await expect(bens.mutation(api.bookmarks.move, { postId: p, folderId: anas })).rejects.toThrow("doesn't exist");
    await expect(bens.mutation(api.bookmarks.renameFolder, { folderId: anas, name: "x" })).rejects.toThrow(
      "doesn't exist",
    );
    await expect(bens.mutation(api.bookmarks.deleteFolder, { folderId: anas })).rejects.toThrow("doesn't exist");
    await expect(bens.query(api.bookmarks.inFolder, { folderId: anas, paginationOpts: page })).rejects.toThrow(
      "doesn't exist",
    );
  });
});
