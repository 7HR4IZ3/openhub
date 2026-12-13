import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { bucketOf } from "@/convex/ranking";
import { countLinks } from "@/lib/source";
import { asUser, drain, getPost, makePost, makeUser, page, setup, type T } from "./helpers";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const DAY = 24 * 60 * 60 * 1000;

async function queue(t: T, moderatorId: Id<"users">) {
  return (await asUser(t, moderatorId).query(api.moderation.queue, { paginationOpts: page })).page;
}

async function log(t: T, moderatorId: Id<"users">) {
  return (await asUser(t, moderatorId).query(api.moderation.log, { paginationOpts: page })).page;
}

function postTarget(id: Id<"posts">) {
  return { kind: "post" as const, id };
}

describe("reports", () => {
  it("groups reports on one target, once per reporter", async () => {
    const t = setup();
    const mod = await makeUser(t, { role: "moderator" });
    const ada = await makeUser(t, { login: "ada" });
    const bob = await makeUser(t, { login: "bob" });
    const cat = await makeUser(t, { login: "cat" });
    const postId = await makePost(t, cat, { body: "buy now" });

    await asUser(t, ada).mutation(api.reports.create, { target: postTarget(postId), reason: "spam", note: " ads " });
    await asUser(t, ada).mutation(api.reports.create, { target: postTarget(postId), reason: "other", note: null });
    await asUser(t, bob).mutation(api.reports.create, { target: postTarget(postId), reason: "spam", note: null });
    await asUser(t, bob).mutation(api.reports.create, { target: { kind: "user", id: cat }, reason: "impersonation", note: null });

    const items = await queue(t, mod);
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      target: postTarget(postId),
      count: 2,
      reasons: [{ reason: "spam", count: 2 }],
      notes: [{ reporter: "ada", reason: "spam", note: "ads" }],
      post: { body: "buy now", author: { login: "cat" }, removed: null, held: false },
      user: null,
    });
    expect(items[1]).toMatchObject({ target: { kind: "user", id: cat }, user: { user: { login: "cat" }, suspended: false } });
  });

  it("refuses your own content, removed posts and signed-out reporters, and is rate-limited", async () => {
    const t = setup();
    const ada = await makeUser(t);
    const bob = await makeUser(t);
    const mine = await makePost(t, ada);
    const gone = await makePost(t, bob, { removedAt: Date.now(), removedReason: "author" });
    const as = asUser(t, ada);
    await expect(as.mutation(api.reports.create, { target: postTarget(mine), reason: "spam", note: null })).rejects.toThrow(/your own/);
    await expect(as.mutation(api.reports.create, { target: { kind: "user", id: ada }, reason: "spam", note: null })).rejects.toThrow(/yourself/);
    await expect(as.mutation(api.reports.create, { target: postTarget(gone), reason: "spam", note: null })).rejects.toThrow(/isn't available/);
    await expect(t.mutation(api.reports.create, { target: postTarget(mine), reason: "spam", note: null })).rejects.toThrow(/Sign in/);
    await expect(
      as.mutation(api.reports.create, { target: { kind: "user", id: bob }, reason: "other", note: "x".repeat(501) }),
    ).rejects.toThrow(/500/);

    const posts = await Promise.all(Array.from({ length: 21 }, () => makePost(t, bob)));
    for (const p of posts.slice(0, 20)) await as.mutation(api.reports.create, { target: postTarget(p), reason: "spam", note: null });
    await expect(as.mutation(api.reports.create, { target: postTarget(posts[20]!), reason: "spam", note: null })).rejects.toThrow(
      /reports today/,
    );
  });

  it("is for moderators only", async () => {
    const t = setup();
    const ada = await makeUser(t);
    const postId = await makePost(t, await makeUser(t));
    await expect(asUser(t, ada).query(api.moderation.queue, { paginationOpts: page })).rejects.toThrow(/access/);
    await expect(asUser(t, ada).query(api.moderation.log, { paginationOpts: page })).rejects.toThrow(/access/);
    await expect(
      asUser(t, ada).mutation(api.moderation.act, { target: postTarget(postId), action: "remove", note: null }),
    ).rejects.toThrow(/access/);
  });
});

describe("moderation actions", () => {
  it("removes a post, logs it, and restores it", async () => {
    const t = setup();
    const mod = await makeUser(t, { role: "moderator", login: "mod" });
    const ada = await makeUser(t);
    const cat = await makeUser(t);
    const postId = await makePost(t, cat, { body: "bad" });
    await asUser(t, ada).mutation(api.reports.create, { target: postTarget(postId), reason: "harassment", note: null });

    await asUser(t, mod).mutation(api.moderation.act, { target: postTarget(postId), action: "remove", note: "rule 2" });
    expect(await queue(t, mod)).toEqual([]);
    expect((await asUser(t, cat).query(api.posts.get, { postId }))?.removed).toBe("moderator");
    expect((await asUser(t, ada).query(api.posts.feed, { paginationOpts: page })).page).toEqual([]);
    expect((await getPost(t, postId))?.body).toBe("bad");
    const report = await t.run(async (ctx) => (await ctx.db.query("reports").collect())[0]);
    expect(report).toMatchObject({ status: "resolved", resolution: "removed", resolvedBy: mod, lead: false });

    const entries = await log(t, mod);
    expect(entries).toMatchObject([{ action: "remove", moderator: "mod", note: "rule 2", label: "bad", undo: "restore" }]);
    await expect(
      asUser(t, mod).mutation(api.moderation.act, { target: postTarget(postId), action: "remove", note: null }),
    ).rejects.toThrow(/already removed/);

    await asUser(t, mod).mutation(api.moderation.act, { target: postTarget(postId), action: "restore", note: null });
    expect((await asUser(t, ada).query(api.posts.get, { postId }))?.body).toBe("bad");
    expect((await log(t, mod)).map((e) => [e.action, e.undo])).toEqual([
      ["restore", null],
      ["remove", null],
    ]);
  });

  it("suspends a post's author and closes reports on both", async () => {
    const t = setup();
    const mod = await makeUser(t, { role: "moderator" });
    const ada = await makeUser(t);
    const cat = await makeUser(t, { login: "cat" });
    const postId = await makePost(t, cat);
    await asUser(t, ada).mutation(api.reports.create, { target: postTarget(postId), reason: "spam", note: null });
    await asUser(t, ada).mutation(api.reports.create, { target: { kind: "user", id: cat }, reason: "spam", note: null });

    await asUser(t, mod).mutation(api.moderation.act, { target: postTarget(postId), action: "suspend", note: null });
    expect((await t.run((ctx) => ctx.db.get(cat)))?.suspendedAt).toBeTypeOf("number");
    expect(await queue(t, mod)).toEqual([]);
    const [entry] = await log(t, mod);
    expect(entry).toMatchObject({ action: "suspend", target: { kind: "user", id: cat }, label: "@cat", undo: "unsuspend" });
    await expect(asUser(t, cat).mutation(api.posts.createText, { body: "hi" })).rejects.toThrow(/suspended/);

    await asUser(t, mod).mutation(api.moderation.act, { target: { kind: "user", id: cat }, action: "unsuspend", note: null });
    expect((await t.run((ctx) => ctx.db.get(cat)))?.suspendedAt).toBeNull();
  });

  it("won't suspend yourself, a fellow moderator or an admin", async () => {
    const t = setup();
    const mod = await makeUser(t, { role: "moderator" });
    const other = await makeUser(t, { role: "moderator" });
    const admin = await makeUser(t, { role: "admin" });
    const act = (by: Id<"users">, id: Id<"users">) =>
      asUser(t, by).mutation(api.moderation.act, { target: { kind: "user", id }, action: "suspend", note: null });
    await expect(act(mod, mod)).rejects.toThrow(/yourself/);
    await expect(act(mod, other)).rejects.toThrow(/admin/);
    await expect(act(mod, admin)).rejects.toThrow(/admin/);
    await expect(act(admin, admin)).rejects.toThrow(/yourself/);
    await act(admin, other);
    expect((await t.run((ctx) => ctx.db.get(other)))?.suspendedAt).toBeTypeOf("number");
  });

  it("dismisses, and a later report starts a new group", async () => {
    const t = setup();
    const mod = await makeUser(t, { role: "admin" });
    const ada = await makeUser(t);
    const bob = await makeUser(t);
    const postId = await makePost(t, await makeUser(t));
    await asUser(t, ada).mutation(api.reports.create, { target: postTarget(postId), reason: "spam", note: null });
    await asUser(t, mod).mutation(api.moderation.act, { target: postTarget(postId), action: "dismiss", note: null });
    expect(await queue(t, mod)).toEqual([]);
    expect((await getPost(t, postId))?.removedAt).toBeNull();

    await asUser(t, bob).mutation(api.reports.create, { target: postTarget(postId), reason: "other", note: null });
    // Ada's report was resolved, so she can report again too.
    await asUser(t, ada).mutation(api.reports.create, { target: postTarget(postId), reason: "spam", note: null });
    expect((await queue(t, mod)).map((i) => i.count)).toEqual([2]);
  });
});

describe("held posts", () => {
  const LINKS = "see https://a.example https://b.example https://c.example and [d](https://d.example)";

  it("counts links", () => {
    expect(countLinks(LINKS)).toBe(4);
    expect(countLinks("no links, just example.com")).toBe(0);
  });

  it("holds a new account's post with more than three links until a moderator approves it", async () => {
    const t = setup();
    const mod = await makeUser(t, { role: "moderator" });
    const fan = await makeUser(t);
    const ada = await makeUser(t, { login: "ada" });
    const parent = await makePost(t, fan);
    await asUser(t, fan).mutation(api.social.follow, { userId: ada });
    await drain(t);

    const postId = await asUser(t, ada).mutation(api.posts.createText, { body: LINKS });
    const replyId = await asUser(t, ada).mutation(api.posts.reply, { postId: parent, body: LINKS });
    await drain(t);

    expect(await asUser(t, ada).query(api.posts.get, { postId })).toMatchObject({ held: true, body: LINKS });
    expect(await asUser(t, fan).query(api.posts.get, { postId })).toBeNull();
    expect((await asUser(t, fan).query(api.feeds.following, { paginationOpts: page })).page).toEqual([]);
    const forYou = await asUser(t, fan).query(api.feeds.forYou, { bucket: bucketOf(Date.now()), limit: 20 });
    expect(forYou.posts.map((p) => p._id)).not.toContain(postId);
    expect((await getPost(t, parent))?.replyCount).toBe(0);
    const notes = await asUser(t, fan).query(api.notifications.list, { mentions: false, paginationOpts: page });
    expect(notes.page.filter((n) => n.kind !== "follow")).toEqual([]);

    const items = await queue(t, mod);
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      target: postTarget(postId),
      reasons: [{ reason: "spam", count: 1 }],
      notes: [{ reporter: null, note: expect.stringContaining("4 links") }],
      post: { held: true },
    });

    await asUser(t, mod).mutation(api.moderation.act, { target: postTarget(postId), action: "approve", note: null });
    await asUser(t, mod).mutation(api.moderation.act, { target: postTarget(replyId), action: "approve", note: null });
    await drain(t);
    expect((await asUser(t, fan).query(api.posts.get, { postId }))?.held).toBe(false);
    const feed = await asUser(t, fan).query(api.feeds.following, { paginationOpts: page });
    expect(feed.page.map((e) => e.post._id)).toEqual([postId]);
    expect((await getPost(t, parent))?.replyCount).toBe(1);
    expect(await queue(t, mod)).toEqual([]);
  });

  it("doesn't hold older accounts, or posts with three links", async () => {
    const t = setup();
    const ada = await makeUser(t);
    const three = await asUser(t, ada).mutation(api.posts.createText, {
      body: "https://a.example https://b.example https://c.example",
    });
    expect((await getPost(t, three))?.heldAt).toBeNull();
    vi.advanceTimersByTime(8 * DAY);
    const many = await asUser(t, ada).mutation(api.posts.createText, { body: LINKS });
    expect((await getPost(t, many))?.heldAt).toBeNull();
  });

  it("can be removed instead, and deleting it changes no counts", async () => {
    const t = setup();
    const mod = await makeUser(t, { role: "moderator" });
    const ada = await makeUser(t);
    const quoted = await makePost(t, mod);
    const postId = await asUser(t, ada).mutation(api.posts.createText, { body: LINKS, quoteOfId: quoted });
    expect((await getPost(t, quoted))?.quoteCount).toBe(0);
    await asUser(t, ada).mutation(api.posts.remove, { postId });
    await drain(t);
    expect((await getPost(t, quoted))?.quoteCount).toBe(0);

    const second = await asUser(t, ada).mutation(api.posts.createText, { body: LINKS });
    await asUser(t, mod).mutation(api.moderation.act, { target: postTarget(second), action: "remove", note: null });
    expect(await asUser(t, ada).query(api.posts.get, { postId: second })).toMatchObject({ removed: "moderator" });
  });
});
