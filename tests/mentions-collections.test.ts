import { describe, expect, it, vi } from "vitest";
import { api, internal } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { asUser, makePost, makeUser, page, setup, SHA, type T } from "./helpers";

vi.mock("server-only", () => ({}));

async function mentionsOf(t: T, userId: Id<"users">) {
  return await t.run(async (ctx) =>
    (
      await ctx.db
        .query("notifications")
        .withIndex("by_user_kind", (q) => q.eq("userId", userId).eq("kind", "mention"))
        .collect()
    ).map((n) => ({ collectionId: n.collectionId ?? null, count: n.count })),
  );
}

function create(t: T, owner: Id<"users">, description: string, visibility: "public" | "private", isTour = false) {
  return asUser(t, owner).mutation(api.collections.create, { title: "Reading list", description, visibility, isTour });
}

function edit(
  t: T,
  owner: Id<"users">,
  collectionId: Id<"collections">,
  description: string,
  visibility: "public" | "private",
) {
  return asUser(t, owner).mutation(api.collections.edit, {
    collectionId,
    title: "Reading list",
    description,
    visibility,
  });
}

describe("tags in collections and tours (F54)", () => {
  it("a public collection's description notifies the people it tags; a private one doesn't", async () => {
    const t = setup();
    const owner = await makeUser(t);
    const ana = await makeUser(t, { login: "ana" });
    const bo = await makeUser(t, { login: "bo" });
    const pub = await create(t, owner, "Thanks @ana for these", "public");
    await create(t, owner, "Ask @bo", "private");
    expect(await mentionsOf(t, ana)).toEqual([{ collectionId: pub._id, count: 1 }]);
    expect(await mentionsOf(t, bo)).toEqual([]);
  });

  it("an edit notifies only people tagged for the first time", async () => {
    const t = setup();
    const owner = await makeUser(t);
    const ana = await makeUser(t, { login: "ana" });
    const bo = await makeUser(t, { login: "bo" });
    const c = await create(t, owner, "Thanks @ana", "public");
    await edit(t, owner, c._id, "Thanks @ana and @Bo", "public");
    await edit(t, owner, c._id, "Thanks @ana and @bo, again", "public");
    expect(await mentionsOf(t, ana)).toEqual([{ collectionId: c._id, count: 1 }]);
    expect(await mentionsOf(t, bo)).toEqual([{ collectionId: c._id, count: 1 }]);
  });

  it("making a collection public notifies everyone its description and notes tag", async () => {
    const t = setup();
    const owner = await makeUser(t);
    const ana = await makeUser(t, { login: "ana" });
    const bo = await makeUser(t, { login: "bo" });
    const c = await create(t, owner, "For @ana", "private");
    const post = await makePost(t, owner);
    const item = await asUser(t, owner).mutation(api.collections.addItem, {
      collectionId: c._id,
      item: { kind: "post", id: post },
    });
    await asUser(t, owner).mutation(api.collections.setItemNote, { itemId: item, note: "@bo wrote the fix" });
    expect(await mentionsOf(t, bo)).toEqual([]);
    await edit(t, owner, c._id, "For @ana", "public");
    expect(await mentionsOf(t, ana)).toHaveLength(1);
    expect(await mentionsOf(t, bo)).toHaveLength(1);
  });

  it("a note in a public collection notifies; blocks still apply", async () => {
    const t = setup();
    const owner = await makeUser(t);
    const ana = await makeUser(t, { login: "ana" });
    const blocker = await makeUser(t, { login: "blocker" });
    await asUser(t, blocker).mutation(api.privacy.block, { userId: owner });
    const c = await create(t, owner, "", "public");
    const post = await makePost(t, owner);
    const item = await asUser(t, owner).mutation(api.collections.addItem, {
      collectionId: c._id,
      item: { kind: "post", id: post },
    });
    await asUser(t, owner).mutation(api.collections.setItemNote, { itemId: item, note: "@ana and @blocker" });
    expect(await mentionsOf(t, ana)).toHaveLength(1);
    expect(await mentionsOf(t, blocker)).toEqual([]);
  });

  it("a tour step's note notifies", async () => {
    const t = setup();
    const owner = await makeUser(t);
    const ana = await makeUser(t, { login: "ana" });
    const tour = await create(t, owner, "", "public", true);
    await t.mutation(internal.tours.insertStep, {
      userId: owner,
      collectionId: tour._id,
      step: {
        provider: "github",
        owner: "acme",
        repo: "lib",
        commitSha: SHA,
        ref: "main",
        path: "src/a.ts",
        startLine: 1,
        endLine: 5,
      },
      note: "@ana wrote this part",
    });
    expect(await mentionsOf(t, ana)).toEqual([{ collectionId: tour._id, count: 1 }]);
  });

  it("the notification names the collection, and goes when it turns private", async () => {
    const t = setup();
    const owner = await makeUser(t, { login: "owner" });
    const ana = await makeUser(t, { login: "ana" });
    const c = await create(t, owner, "Thanks @ana", "public");
    const list = () => asUser(t, ana).query(api.notifications.list, { mentions: true, paginationOpts: page });
    const [n] = (await list()).page;
    expect(n).toMatchObject({
      kind: "mention",
      post: null,
      collection: { title: "Reading list", ownerLogin: "owner", slug: c.slug, isTour: false },
    });
    await edit(t, owner, c._id, "Thanks @ana", "private");
    expect((await list()).page).toEqual([]);
  });

  it("suggests a tour's maintainers, then the authors of the posts a collection holds", async () => {
    const t = setup();
    const owner = await makeUser(t);
    const writer = await makeUser(t, { login: "writer" });
    const maint = await makeUser(t, { login: "maint" });
    const tour = await create(t, owner, "", "public", true);
    await t.run(async (ctx) => {
      await ctx.db.patch(tour._id, { tourRepo: { owner: "acme", repo: "lib", repoKey: "github:acme/lib" } });
      await ctx.db.insert("repoRoles", { repoKey: "github:acme/lib", userId: maint, role: "owner", checkedAt: 0 });
    });
    const post = await makePost(t, writer);
    await asUser(t, owner).mutation(api.collections.addItem, {
      collectionId: tour._id,
      item: { kind: "post", id: post },
    });
    const out = await asUser(t, owner).query(api.mentions.suggest, {
      q: "",
      replyToId: null,
      quoteOfId: null,
      collectionId: tour._id,
    });
    expect(out.map((s) => [s.login, s.group, s.role?.role ?? null])).toEqual([
      ["maint", "thread", "owner"],
      ["writer", "thread", null],
    ]);
  });

  it("gives no people from someone else's private collection", async () => {
    const t = setup();
    const owner = await makeUser(t);
    const other = await makeUser(t);
    const writer = await makeUser(t, { login: "writer" });
    const c = await create(t, owner, "", "private");
    const post = await makePost(t, writer);
    await asUser(t, owner).mutation(api.collections.addItem, { collectionId: c._id, item: { kind: "post", id: post } });
    const out = await asUser(t, other).query(api.mentions.suggest, {
      q: "",
      replyToId: null,
      quoteOfId: null,
      collectionId: c._id,
    });
    expect(out).toEqual([]);
  });
});
