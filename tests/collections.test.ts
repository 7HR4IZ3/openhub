import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { slugify } from "@/lib/source";
import { asUser, drain, lines, makePost, makeUser, page, ref, setup, stubGitHub, type T } from "./helpers";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

async function make(t: T, userId: Id<"users">, title = "Parsers", visibility: "public" | "private" = "public") {
  return await asUser(t, userId).mutation(api.collections.create, { title, description: null, visibility });
}

async function snippet(t: T, userId: Id<"users">, start = 1) {
  return await asUser(t, userId).action(api.snippets.save, { ref: ref("a.ts", start, start + 1) });
}

async function itemsOf(t: T, viewer: Id<"users"> | null, collectionId: Id<"collections">) {
  const q = viewer ? asUser(t, viewer) : t;
  return (await q.query(api.collections.items, { collectionId, paginationOpts: page })).page;
}

async function count(t: T, collectionId: Id<"collections">) {
  return (await t.run((ctx) => ctx.db.get(collectionId)))?.itemCount;
}

describe("slugify", () => {
  it("makes URL-safe slugs", () => {
    expect(slugify("  Café: Parsers & Lexers!! ")).toBe("cafe-parsers-lexers");
    expect(slugify("???")).toBe("collection");
  });
});

describe("collections", () => {
  it("gives unique slugs and hides private collections from others", async () => {
    const t = setup();
    const ana = await makeUser(t, { login: "ana" });
    const ben = await makeUser(t);
    const a = await make(t, ana, "Parsers");
    const b = await make(t, ana, "parsers", "private");
    expect([a.slug, b.slug]).toEqual(["parsers", "parsers-2"]);
    expect(await asUser(t, ben).query(api.collections.get, { login: "ana", slug: "parsers" })).not.toBeNull();
    expect(await t.query(api.collections.get, { login: "ANA", slug: "parsers" })).not.toBeNull();
    expect(await asUser(t, ben).query(api.collections.get, { login: "ana", slug: "parsers-2" })).toBeNull();
    expect((await asUser(t, ana).query(api.collections.get, { login: "ana", slug: "parsers-2" }))?.viewerIsOwner).toBe(
      true,
    );
    await expect(itemsOf(t, ben, b._id)).rejects.toThrow("isn't available");
    const listed = await asUser(t, ben).query(api.collections.byOwner, { ownerId: ana, paginationOpts: page });
    expect(listed.page.map((c) => c.slug)).toEqual(["parsers"]);
    const own = await asUser(t, ana).query(api.collections.byOwner, { ownerId: ana, paginationOpts: page });
    expect(own.page).toHaveLength(2);
    expect((await asUser(t, ben).query(api.users.profile, { login: "ana" }))?.collectionCount).toBe(1);
  });

  it("hides collections across a block and from a suspended owner", async () => {
    const t = setup();
    const ana = await makeUser(t, { login: "ana" });
    const ben = await makeUser(t);
    const cy = await makeUser(t);
    const c = await make(t, ana);
    await asUser(t, ben).mutation(api.privacy.block, { userId: ana });
    expect(await asUser(t, ben).query(api.collections.get, { login: "ana", slug: c.slug })).toBeNull();
    expect((await asUser(t, ben).query(api.collections.byOwner, { ownerId: ana, paginationOpts: page })).page).toEqual(
      [],
    );
    expect(await asUser(t, cy).query(api.collections.get, { login: "ana", slug: c.slug })).not.toBeNull();
    await t.run((ctx) => ctx.db.patch(ana, { suspendedAt: Date.now() }));
    expect(await asUser(t, cy).query(api.collections.get, { login: "ana", slug: c.slug })).toBeNull();
    expect(await asUser(t, ana).query(api.collections.get, { login: "ana", slug: c.slug })).not.toBeNull();
  });

  it("adds only your own snippets and posts you can see, once each", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const ben = await makeUser(t);
    stubGitHub({ "acme/lib/a.ts": lines(10) });
    const c = await make(t, ana);
    const mine = await snippet(t, ana);
    const bens = await snippet(t, ben);
    const as = asUser(t, ana);
    const i1 = await as.mutation(api.collections.addItem, { collectionId: c._id, item: { kind: "snippet", id: mine } });
    expect(await as.mutation(api.collections.addItem, { collectionId: c._id, item: { kind: "snippet", id: mine } })).toBe(
      i1,
    );
    await expect(
      as.mutation(api.collections.addItem, { collectionId: c._id, item: { kind: "snippet", id: bens } }),
    ).rejects.toThrow("doesn't exist");
    const hidden = await makePost(t, ben);
    await asUser(t, ben).mutation(api.privacy.block, { userId: ana });
    await expect(
      as.mutation(api.collections.addItem, { collectionId: c._id, item: { kind: "post", id: hidden } }),
    ).rejects.toThrow("isn't available");
    await expect(
      asUser(t, ben).mutation(api.collections.addItem, { collectionId: c._id, item: { kind: "post", id: hidden } }),
    ).rejects.toThrow("doesn't exist");
    await as.mutation(api.collections.setItemNote, { itemId: i1, note: "  public words " });
    await expect(as.mutation(api.collections.setItemNote, { itemId: i1, note: "x".repeat(501) })).rejects.toThrow(
      "at most 500",
    );
    const [item] = await itemsOf(t, null, c._id);
    expect(item?.note).toBe("public words");
    expect(item?.entry.kind).toBe("snippet");
    expect(await count(t, c._id)).toBe(1);
  });

  it("shows posts the viewer can't see as unavailable, and never the snippet's note", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const ben = await makeUser(t);
    const cy = await makeUser(t);
    stubGitHub({ "acme/lib/a.ts": lines(10) });
    const c = await make(t, ana);
    const s = await snippet(t, ana);
    await asUser(t, ana).mutation(api.snippets.setNote, { snippetId: s, note: "secret" });
    const post = await makePost(t, ben);
    const as = asUser(t, ana);
    await as.mutation(api.collections.addItem, { collectionId: c._id, item: { kind: "snippet", id: s } });
    await as.mutation(api.collections.addItem, { collectionId: c._id, item: { kind: "post", id: post } });
    await asUser(t, ben).mutation(api.privacy.block, { userId: cy });
    const seen = await itemsOf(t, cy, c._id);
    expect(seen.map((i) => i.entry.kind)).toEqual(["snippet", "unavailable"]);
    expect(JSON.stringify(seen)).not.toContain("secret");
  });

  it("keeps order through many moves to one spot", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const as = asUser(t, ana);
    const c = await make(t, ana);
    const ids = [];
    for (let i = 0; i < 4; i++) {
      const post = await makePost(t, ana, { body: `p${i}` });
      ids.push(await as.mutation(api.collections.addItem, { collectionId: c._id, item: { kind: "post", id: post } }));
    }
    const [a, b, c2, d] = ids as [Id<"collectionItems">, ...Id<"collectionItems">[]];
    // Alternately move the last two in front of b: the gap before b halves every time.
    for (let i = 0; i < 80; i++) {
      await as.mutation(api.collections.moveItem, { itemId: i % 2 ? c2! : d!, beforeId: b! });
    }
    const order = (await itemsOf(t, ana, c._id)).map((i) => i._id);
    expect(order).toEqual([a, d, c2, b]);
    const positions = (await itemsOf(t, ana, c._id)).map((i) => i.position);
    expect(new Set(positions).size).toBe(4);
    await as.mutation(api.collections.moveItem, { itemId: a, beforeId: null });
    await as.mutation(api.collections.moveItem, { itemId: b!, beforeId: d! });
    expect((await itemsOf(t, ana, c._id)).map((i) => i._id)).toEqual([b, d, c2, a]);
  });

  it("drops a deleted snippet's items, and a deleted collection's items in the background", async () => {
    const t = setup();
    const ana = await makeUser(t);
    stubGitHub({ "acme/lib/a.ts": lines(10) });
    const c1 = await make(t, ana, "One");
    const c2 = await make(t, ana, "Two");
    const s = await snippet(t, ana);
    const as = asUser(t, ana);
    for (const c of [c1, c2]) {
      await as.mutation(api.collections.addItem, { collectionId: c._id, item: { kind: "snippet", id: s } });
    }
    await as.mutation(api.snippets.remove, { snippetId: s });
    expect(await itemsOf(t, ana, c1._id)).toEqual([]);
    expect(await count(t, c2._id)).toBe(0);

    const s2 = await snippet(t, ana, 3);
    const item = await as.mutation(api.collections.addItem, { collectionId: c2._id, item: { kind: "snippet", id: s2 } });
    await as.mutation(api.collections.remove, { collectionId: c2._id });
    await drain(t);
    expect(await t.run((ctx) => ctx.db.get(item))).toBeNull();
    expect((await asUser(t, ana).query(api.snippets.list, { repoKey: null, paginationOpts: page })).page).toHaveLength(1);
  });

  it("limits titles, descriptions and the number of collections", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const as = asUser(t, ana);
    await expect(make(t, ana, "x".repeat(81))).rejects.toThrow("at most 80");
    await expect(
      as.mutation(api.collections.create, { title: "A", description: "x".repeat(501), visibility: "public" }),
    ).rejects.toThrow("at most 500");
    for (let i = 0; i < 100; i++) await make(t, ana, `C${i}`, "private");
    await expect(make(t, ana, "One more")).rejects.toThrow("at most 100");
  });
});

describe("forking from collections", () => {
  it("credits the collection, and refuses private ones", async () => {
    const t = setup();
    const ana = await makeUser(t, { login: "ana" });
    const ben = await makeUser(t);
    stubGitHub({ "acme/lib/a.ts": lines(10) });
    const pub = await make(t, ana, "Open");
    const priv = await make(t, ana, "Closed", "private");
    const s = await snippet(t, ana);
    const as = asUser(t, ana);
    const i1 = await as.mutation(api.collections.addItem, { collectionId: pub._id, item: { kind: "snippet", id: s } });
    const i2 = await as.mutation(api.collections.addItem, { collectionId: priv._id, item: { kind: "snippet", id: s } });
    await expect(asUser(t, ben).mutation(api.snippets.forkItem, { itemId: i2 })).rejects.toThrow("isn't available");
    await asUser(t, ben).mutation(api.snippets.forkItem, { itemId: i1 });
    const lib = async () => (await asUser(t, ben).query(api.snippets.list, { repoKey: null, paginationOpts: page })).page;
    expect((await lib())[0]?.credit).toEqual({ kind: "collection", login: "ana", slug: "open", title: "Open" });
    await as.mutation(api.collections.edit, {
      collectionId: pub._id,
      title: "Open",
      description: null,
      visibility: "private",
    });
    expect((await lib())[0]?.credit).toEqual({ kind: "gone", from: "collection" });
    expect((await lib())[0]?.source.code).toBe("line 1\nline 2");
  });
});

describe("collection moderation", () => {
  it("reports, removes and restores a collection", async () => {
    const t = setup();
    const mod = await makeUser(t, { role: "moderator" });
    const ana = await makeUser(t, { login: "ana" });
    const ben = await makeUser(t);
    const c = await make(t, ana);
    const target = { kind: "collection" as const, id: c._id };
    await expect(
      asUser(t, ana).mutation(api.reports.create, { target, reason: "spam", note: null }),
    ).rejects.toThrow("your own collection");
    await asUser(t, ben).mutation(api.reports.create, { target, reason: "spam", note: "ads" });
    const queue = await asUser(t, mod).query(api.moderation.queue, { paginationOpts: page });
    expect(queue.page[0]?.collection?.title).toBe("Parsers");
    await asUser(t, mod).mutation(api.moderation.act, { target, action: "remove", note: null });
    expect(await asUser(t, ben).query(api.collections.get, { login: "ana", slug: c.slug })).toBeNull();
    expect((await asUser(t, ana).query(api.collections.get, { login: "ana", slug: c.slug }))?.removed).toBe(true);
    const log = await asUser(t, mod).query(api.moderation.log, { paginationOpts: page });
    expect(log.page[0]).toMatchObject({ label: "Parsers", href: "/u/ana/c/parsers", undo: "restore" });
    await asUser(t, mod).mutation(api.moderation.act, { target, action: "restore", note: null });
    expect(await asUser(t, ben).query(api.collections.get, { login: "ana", slug: c.slug })).not.toBeNull();
  });

  it("holds a new account's link-heavy public collection until approved", async () => {
    const t = setup();
    const mod = await makeUser(t, { role: "moderator" });
    const ana = await makeUser(t, { login: "ana" });
    const ben = await makeUser(t);
    const links = "https://a.dev https://b.dev https://c.dev https://d.dev";
    const c = await asUser(t, ana).mutation(api.collections.create, {
      title: "Links",
      description: links,
      visibility: "public",
    });
    expect(await asUser(t, ben).query(api.collections.get, { login: "ana", slug: c.slug })).toBeNull();
    expect((await asUser(t, ana).query(api.collections.get, { login: "ana", slug: c.slug }))?.held).toBe(true);
    const queue = await asUser(t, mod).query(api.moderation.queue, { paginationOpts: page });
    expect(queue.page[0]?.collection?.held).toBe(true);
    await asUser(t, mod).mutation(api.moderation.act, {
      target: { kind: "collection", id: c._id },
      action: "approve",
      note: null,
    });
    expect(await asUser(t, ben).query(api.collections.get, { login: "ana", slug: c.slug })).not.toBeNull();
  });
});
