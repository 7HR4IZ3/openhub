import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { MAX_IMAGE_BYTES } from "@/lib/source";
import { asUser, makeUser, setup, type T } from "./helpers";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

/** Stores a file as if uploaded, and registers it as `userId`'s. */
async function upload(t: T, userId: Id<"users">, type = "image/png", bytes = 16): Promise<Id<"_storage">> {
  const storageId = await t.run((ctx) => ctx.storage.store(new Blob([new Uint8Array(bytes)], { type })));
  expect(await asUser(t, userId).mutation(api.media.register, { storageId })).toBeNull();
  return storageId;
}

async function stored(t: T, storageId: Id<"_storage">) {
  return await t.run((ctx) => ctx.db.system.get("_storage", storageId));
}

describe("images", () => {
  it("publishes your own images with alt text and shows them", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const a = await upload(t, ana);
    const b = await upload(t, ana, "image/jpeg");
    const postId = await asUser(t, ana).mutation(api.posts.createText, {
      body: "Before and after",
      images: [
        { storageId: a, alt: "  The old layout  " },
        { storageId: b, alt: "The new layout" },
      ],
    });
    const post = await t.query(api.posts.get, { postId });
    expect(post!.images.map((i) => i.alt)).toEqual(["The old layout", "The new layout"]);
    expect(post!.images.every((i) => typeof i.url === "string" && i.url.length > 0)).toBe(true);
    // An upload goes on one post only.
    await expect(
      asUser(t, ana).mutation(api.posts.createText, { body: "Again", images: [{ storageId: a, alt: "Again" }] }),
    ).rejects.toThrow(/isn't available/);
  });

  it("refuses someone else's upload, a wrong type or size, and missing alt text", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const ben = await makeUser(t);
    const bens = await upload(t, ben);
    await expect(
      asUser(t, ana).mutation(api.posts.createText, { body: "Mine", images: [{ storageId: bens, alt: "x" }] }),
    ).rejects.toThrow(/isn't available/);
    // Registering it doesn't make it yours.
    await expect(asUser(t, ana).mutation(api.media.register, { storageId: bens })).rejects.toThrow(/isn't available/);

    const svgId = await t.run((ctx) => ctx.storage.store(new Blob(["<svg/>"], { type: "image/svg+xml" })));
    expect(await asUser(t, ana).mutation(api.media.register, { storageId: svgId })).toMatch(/PNG, JPEG/);
    expect(await stored(t, svgId)).toBeNull();

    const bigId = await t.run((ctx) =>
      ctx.storage.store(new Blob([new Uint8Array(MAX_IMAGE_BYTES + 1)], { type: "image/png" })),
    );
    expect(await asUser(t, ana).mutation(api.media.register, { storageId: bigId })).toMatch(/8 MB/);
    expect(await stored(t, bigId)).toBeNull();

    const mine = await upload(t, ana);
    await expect(
      asUser(t, ana).mutation(api.posts.createText, { body: "No alt", images: [{ storageId: mine, alt: "   " }] }),
    ).rejects.toThrow(/Describe each image/);
    await expect(
      asUser(t, ana).mutation(api.posts.createText, {
        body: "Too many",
        images: Array.from({ length: 5 }, () => ({ storageId: mine, alt: "x" })),
      }),
    ).rejects.toThrow(/at most 4/);
    await expect(
      asUser(t, ana).mutation(api.posts.createText, {
        body: "Poll",
        images: [{ storageId: mine, alt: "x" }],
        poll: { options: ["a", "b"], duration: 60 * 60 * 1000 },
      }),
    ).rejects.toThrow(/poll or images/);
  });

  it("limits uploads per day", async () => {
    const t = setup();
    const ana = await makeUser(t);
    // A new account gets ten a day.
    for (let i = 0; i < 10; i++) await asUser(t, ana).mutation(api.media.uploadUrl, {});
    await expect(asUser(t, ana).mutation(api.media.uploadUrl, {})).rejects.toThrow(/uploaded a lot today/);
  });

  it("deletes unused uploads after a day, and a deleted post's images", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const unused = await upload(t, ana);
    const used = await upload(t, ana);
    const postId = await asUser(t, ana).mutation(api.posts.createText, {
      body: "Kept",
      images: [{ storageId: used, alt: "A diagram" }],
    });

    await t.mutation(internal.media.cleanup, {});
    expect(await stored(t, unused)).not.toBeNull();
    vi.advanceTimersByTime(24 * 60 * 60 * 1000 + 1);
    await t.mutation(internal.media.cleanup, {});
    expect(await stored(t, unused)).toBeNull();
    expect(await stored(t, used)).not.toBeNull();

    await asUser(t, ana).mutation(api.posts.remove, { postId });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await stored(t, used)).toBeNull();
    expect(await t.run((ctx) => ctx.db.query("uploads").collect())).toEqual([]);
  });

  it("hides a removed post's images", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const ben = await makeUser(t);
    const img = await upload(t, ana);
    const postId = await asUser(t, ana).mutation(api.posts.createText, {
      body: "Look",
      images: [{ storageId: img, alt: "A chart" }],
    });
    await asUser(t, ben).mutation(api.posts.reply, { postId, body: "Nice" });
    await asUser(t, ana).mutation(api.posts.remove, { postId });
    const post = await t.query(api.posts.get, { postId });
    expect(post!.images).toEqual([]);
    expect(await stored(t, img)).toBeNull();
  });
});
