import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/convex/_generated/api";
import { normalizeWebsite, topLanguages } from "@/lib/source";
import { asUser, makePost, makeUser, page, setup } from "./helpers";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("normalizeWebsite", () => {
  it("accepts web links and makes them https", () => {
    expect(normalizeWebsite("ada.dev")).toBe("https://ada.dev");
    expect(normalizeWebsite("http://ada.dev/blog/")).toBe("https://ada.dev/blog");
    expect(normalizeWebsite("javascript:alert(1)")).toBeNull();
    expect(normalizeWebsite("not a url")).toBeNull();
    expect(normalizeWebsite("localhost")).toBeNull();
    expect(normalizeWebsite("https://user:pw@ada.dev")).toBeNull();
  });
});

describe("profiles", () => {
  it("edits the bio and website within limits", async () => {
    const t = setup();
    const ana = await makeUser(t, { login: "ana" });
    const as = asUser(t, ana);
    await as.mutation(api.users.updateProfile, { bio: "  Reads\n compilers ", website: "ana.dev" });
    expect(await t.query(api.users.profile, { login: "ana" })).toMatchObject({
      bio: "Reads compilers",
      website: "https://ana.dev",
    });
    await expect(as.mutation(api.users.updateProfile, { bio: "x".repeat(161), website: null })).rejects.toThrow(
      "160 characters",
    );
    await expect(as.mutation(api.users.updateProfile, { bio: null, website: "ftp://x.y" })).rejects.toThrow(
      "isn't a valid link",
    );
    expect((await t.query(api.users.profile, { login: "ana" }))?.showLanguages).toBe(true);
    await as.mutation(api.users.updateProfile, { bio: "Reads compilers", website: "ana.dev", showLanguages: false });
    expect(await t.query(api.users.profile, { login: "ana" })).toMatchObject({
      bio: "Reads compilers",
      showLanguages: false,
      likesPublic: false,
    });
    await as.mutation(api.users.updateProfile, { bio: "", website: "" });
    expect(await t.query(api.users.profile, { login: "ana" })).toMatchObject({ bio: null, website: null });
  });

  it("pins only your own top-level posts, and hides a removed one", async () => {
    const t = setup();
    const ana = await makeUser(t, { login: "ana" });
    const ben = await makeUser(t);
    const as = asUser(t, ana);
    const p = await as.mutation(api.posts.createText, { body: "Pin me", quoteOfId: null });
    const bens = await asUser(t, ben).mutation(api.posts.createText, { body: "Not yours", quoteOfId: null });
    const reply = await as.mutation(api.posts.reply, { postId: bens, body: "A reply" });
    await expect(as.mutation(api.users.pin, { postId: bens })).rejects.toThrow("only your own");
    await expect(as.mutation(api.users.pin, { postId: reply })).rejects.toThrow("Replies can't");
    await as.mutation(api.users.pin, { postId: p });
    const profile = await asUser(t, ben).query(api.users.profile, { login: "ana" });
    expect(profile?.pinned?._id).toBe(p);
    expect(profile?.pinned?.pinned).toBe(true);
    await as.mutation(api.posts.remove, { postId: p });
    expect((await t.query(api.users.profile, { login: "ana" }))?.pinned).toBeNull();
  });

  it("lists a person's replies", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const ben = await makeUser(t);
    const p = await asUser(t, ben).mutation(api.posts.createText, { body: "Hi", quoteOfId: null });
    const r = await asUser(t, ana).mutation(api.posts.reply, { postId: p, body: "Hello" });
    const replies = await t.query(api.posts.repliesByAuthor, { authorId: ana, paginationOpts: page });
    expect(replies.page.map((x) => x._id)).toEqual([r]);
    const posts = await t.query(api.posts.byAuthor, { authorId: ana, paginationOpts: page });
    expect(posts.page).toEqual([]);
  });

  it("lists the posts a person loved, newest first, privately unless made public", async () => {
    const t = setup();
    const ana = await makeUser(t, { login: "ana" });
    const ben = await makeUser(t);
    const cat = await makeUser(t);
    const first = await makePost(t, ben, { body: "First" });
    const second = await makePost(t, ben, { body: "Second" });
    const idea = await makePost(t, ben, { body: "An idea" });
    const gone = await makePost(t, ben, { body: "Removed later" });
    const held = await makePost(t, ben, { body: "Held", heldAt: Date.now() });
    const as = asUser(t, ana);
    await as.mutation(api.social.react, { postId: first, kind: "like" });
    await as.mutation(api.social.react, { postId: second, kind: "like" });
    await as.mutation(api.social.react, { postId: idea, kind: "til" });
    await as.mutation(api.social.react, { postId: gone, kind: "like" });
    await t.run((ctx) => ctx.db.insert("reactions", { postId: held, userId: ana, kind: "like" }));
    await t.run((ctx) => ctx.db.patch(gone, { removedAt: Date.now(), removedReason: "moderator" }));
    const ids = async (viewer: typeof ana | null) => {
      const q = viewer ? asUser(t, viewer) : t;
      return (await q.query(api.posts.liked, { userId: ana, paginationOpts: page })).page.map((p) => p._id);
    };
    expect(await ids(ana)).toEqual([second, first]);
    expect(await ids(cat)).toEqual([]);
    expect(await ids(null)).toEqual([]);
    expect((await t.query(api.users.profile, { login: "ana" }))?.likesPublic).toBe(false);

    await as.mutation(api.users.updateProfile, { bio: "Hi", website: null, likesPublic: true });
    expect(await ids(cat)).toEqual([second, first]);
    expect(await ids(null)).toEqual([second, first]);
    expect((await t.query(api.users.profile, { login: "ana" }))?.likesPublic).toBe(true);

    // Editing the bio alone keeps the setting.
    await as.mutation(api.users.updateProfile, { bio: "Hello", website: null });
    expect(await ids(cat)).toEqual([second, first]);
    await as.mutation(api.users.updateProfile, { bio: "Hello", website: null, likesPublic: false });
    expect(await ids(cat)).toEqual([]);
    expect(await ids(ana)).toEqual([second, first]);
  });

  it("shows no likes across a block, or for a suspended account", async () => {
    const t = setup();
    const ana = await makeUser(t, { login: "ana" });
    const ben = await makeUser(t);
    const cat = await makeUser(t);
    const p = await makePost(t, cat);
    await asUser(t, ana).mutation(api.social.react, { postId: p, kind: "like" });
    await asUser(t, ana).mutation(api.users.updateProfile, { bio: null, website: null, likesPublic: true });
    await asUser(t, ana).mutation(api.privacy.block, { userId: ben });
    const liked = (viewer: typeof ana) =>
      asUser(t, viewer).query(api.posts.liked, { userId: ana, paginationOpts: page });
    expect((await liked(ben)).page).toEqual([]);
    expect((await liked(cat)).page).toHaveLength(1);
    await t.run((ctx) => ctx.db.patch(ana, { suspendedAt: Date.now() }));
    expect((await liked(cat)).page).toEqual([]);
    expect((await liked(ana)).page).toHaveLength(1);
  });
});

describe("topLanguages", () => {
  it("counts own repositories' languages, leaving out forks", () => {
    const repo = (language: string | null, fork = false) => ({ language, fork });
    expect(
      topLanguages([
        repo("Go"),
        repo("TypeScript"),
        repo("TypeScript"),
        repo("Rust", true),
        repo("Rust", true),
        repo(null),
        repo("C++"),
        repo("Go"),
        repo("Shell"),
      ]),
    ).toEqual(["l:go", "l:typescript", "l:c++"]);
    expect(topLanguages([])).toEqual([]);
  });
});
