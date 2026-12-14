import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { MAX_VIEW_BATCH, viewBatch } from "@/lib/views";
import { asUser, makePost, makeUser, setup, type T } from "./helpers";

const views = (t: T, as: Id<"users">, postId: Id<"posts">) => asUser(t, as).query(api.views.forPost, { postId });

describe("view batches", () => {
  it("keeps distinct, well-formed ids, at most a batch", () => {
    const ids = Array.from({ length: 60 }, (_, i) => `post${String(i).padStart(8, "0")}`);
    expect(viewBatch([...ids, ids[0]])).toHaveLength(MAX_VIEW_BATCH);
    expect(viewBatch(["abc", "x".repeat(70), 42, "ok0123456789", "ok0123456789"])).toEqual(["ok0123456789"]);
    expect(viewBatch("nope")).toEqual([]);
  });
});

describe("view counts", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("counts others' views once per batch entry, never your own or held and removed posts", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const ben = await makeUser(t);
    const post = await makePost(t, ana);
    const held = await makePost(t, ana, { heldAt: Date.now() });
    const removed = await makePost(t, ana, { removedAt: Date.now() });

    expect(await asUser(t, ben).mutation(api.views.record, { ids: [post, post, held, removed, "notanid000"] })).toBe(1);
    // Your own views don't count.
    expect(await asUser(t, ana).mutation(api.views.record, { ids: [post] })).toBe(0);
    expect(await views(t, ana, post)).toBe(1);
    expect(await views(t, ana, held)).toBe(0);
    // Only the author can read a count.
    expect(await views(t, ben, post)).toBeNull();
    expect(await t.query(api.views.forPost, { postId: post })).toBeNull();
    // Signed out, a batch through the client counts nothing.
    expect(await t.mutation(api.views.record, { ids: [post] })).toBe(0);
  });

  it("caps a batch at 50 posts and limits batches per person", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const ben = await makeUser(t);
    const posts = [];
    for (let i = 0; i < 55; i++) posts.push(await makePost(t, ana));
    expect(await asUser(t, ben).mutation(api.views.record, { ids: posts })).toBe(MAX_VIEW_BATCH);
    let counted = 0;
    for (let i = 0; i < 25; i++) counted += await asUser(t, ben).mutation(api.views.record, { ids: [posts[0]!] });
    // 20 batches a minute, one already spent.
    expect(counted).toBe(19);
    expect(await views(t, ana, posts[0]!)).toBe(20);
  });

  it("counts signed-out readers only through the server, per visitor", async () => {
    vi.stubEnv("OPENHUB_SERVER_SECRET", "server-secret");
    const t = setup();
    const ana = await makeUser(t);
    const post = await makePost(t, ana);
    await expect(
      t.mutation(api.views.recordAnonymous, { secret: "guess", visitor: "v1", ids: [post] }),
    ).rejects.toThrow(/Not allowed/);
    expect(await t.mutation(api.views.recordAnonymous, { secret: "server-secret", visitor: "v1", ids: [post] })).toBe(
      1,
    );
    expect(await t.mutation(api.views.recordAnonymous, { secret: "server-secret", visitor: "v2", ids: [post] })).toBe(
      1,
    );
    expect(await views(t, ana, post)).toBe(2);
  });
});
