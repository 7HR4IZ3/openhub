import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { asUser, drain, getPost, makePost, makeUser, page, setup, type T } from "./helpers";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

async function ask(t: T, userId: Id<"users">) {
  return await asUser(t, userId).mutation(api.posts.createText, { body: "Why?", quoteOfId: null, question: true });
}

async function answers(t: T, userId: Id<"users">) {
  const all = await asUser(t, userId).query(api.notifications.list, { mentions: false, paginationOpts: page });
  return all.page.filter((n) => n.kind === "answer");
}

describe("questions", () => {
  it("marks a question and accepts an answer, telling its author once", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const ben = await makeUser(t);
    const cy = await makeUser(t);
    const q = await ask(t, ana);
    expect((await t.query(api.posts.get, { postId: q }))?.question).toBe(true);
    const a1 = await asUser(t, ben).mutation(api.posts.reply, { postId: q, body: "Because" });
    const a2 = await asUser(t, cy).mutation(api.posts.reply, { postId: q, body: "Also" });

    await asUser(t, ana).mutation(api.posts.acceptAnswer, { postId: q, replyId: a1 });
    expect((await getPost(t, q))?.acceptedReplyId).toBe(a1);
    // Replacing it, taking it back and accepting again.
    await asUser(t, ana).mutation(api.posts.acceptAnswer, { postId: q, replyId: a2 });
    expect((await getPost(t, q))?.acceptedReplyId).toBe(a2);
    await asUser(t, ana).mutation(api.posts.acceptAnswer, { postId: q, replyId: null });
    expect((await getPost(t, q))?.acceptedReplyId).toBeNull();
    await asUser(t, ana).mutation(api.posts.acceptAnswer, { postId: q, replyId: a1 });
    await drain(t);
    expect(await answers(t, ben)).toHaveLength(1);
    expect(await answers(t, cy)).toHaveLength(1);
  });

  it("lets only the asker accept, and only a direct reply by someone else", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const ben = await makeUser(t);
    const q = await ask(t, ana);
    const a = await asUser(t, ben).mutation(api.posts.reply, { postId: q, body: "Because" });
    const deeper = await asUser(t, ana).mutation(api.posts.reply, { postId: a, body: "Thanks" });
    const own = await asUser(t, ana).mutation(api.posts.reply, { postId: q, body: "Update" });
    const plain = await makePost(t, ana);
    const plainReply = await asUser(t, ben).mutation(api.posts.reply, { postId: plain, body: "Hi" });

    await expect(asUser(t, ben).mutation(api.posts.acceptAnswer, { postId: q, replyId: a })).rejects.toThrow(
      "Only the person who asked",
    );
    await expect(asUser(t, ana).mutation(api.posts.acceptAnswer, { postId: q, replyId: deeper })).rejects.toThrow(
      "isn't available",
    );
    await expect(asUser(t, ana).mutation(api.posts.acceptAnswer, { postId: q, replyId: own })).rejects.toThrow(
      "your own reply",
    );
    await expect(
      asUser(t, ana).mutation(api.posts.acceptAnswer, { postId: plain, replyId: plainReply }),
    ).rejects.toThrow("isn't a question");
  });

  it("clears the accepted answer when it is deleted or removed", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const ben = await makeUser(t);
    const mod = await makeUser(t, { role: "moderator" });
    const q = await ask(t, ana);
    const a1 = await asUser(t, ben).mutation(api.posts.reply, { postId: q, body: "One" });
    await asUser(t, ana).mutation(api.posts.acceptAnswer, { postId: q, replyId: a1 });
    await asUser(t, ben).mutation(api.posts.remove, { postId: a1 });
    expect((await getPost(t, q))?.acceptedReplyId).toBeNull();

    const a2 = await asUser(t, ben).mutation(api.posts.reply, { postId: q, body: "Two" });
    await asUser(t, ana).mutation(api.posts.acceptAnswer, { postId: q, replyId: a2 });
    await asUser(t, mod).mutation(api.moderation.act, {
      target: { kind: "post", id: a2 },
      action: "remove",
      note: null,
    });
    expect((await getPost(t, q))?.acceptedReplyId).toBeNull();
  });

  it("doesn't tell someone who blocked the asker", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const ben = await makeUser(t);
    const q = await ask(t, ana);
    const a = await asUser(t, ben).mutation(api.posts.reply, { postId: q, body: "Because" });
    await asUser(t, ben).mutation(api.privacy.block, { userId: ana });
    // Blocked both ways: the asker can no longer see the reply to accept it.
    await expect(asUser(t, ana).mutation(api.posts.acceptAnswer, { postId: q, replyId: a })).rejects.toThrow(
      "isn't available",
    );
    expect(await answers(t, ben)).toHaveLength(0);
  });

  it("lists a repository's questions", async () => {
    const t = setup();
    const ana = await makeUser(t);
    await makePost(t, ana, { repoKey: "github:acme/lib", kind: "question", body: "Q" });
    await makePost(t, ana, { repoKey: "github:acme/lib", body: "Not a question" });
    const qs = await t.query(api.posts.questionsByRepo, { owner: "acme", repo: "lib", paginationOpts: page });
    expect(qs.page.map((p) => p.body)).toEqual(["Q"]);
  });
});
