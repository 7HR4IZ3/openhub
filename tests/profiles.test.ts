import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/convex/_generated/api";
import { normalizeWebsite } from "@/lib/source";
import { asUser, makeUser, page, setup } from "./helpers";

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
});
