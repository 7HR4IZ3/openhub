import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/convex/_generated/api";
import { asUser, drain, getPost, lines, makeUser, ref, setup, stubGitHub } from "./helpers";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("publishWithSource", () => {
  it("fetches the lines itself and stores them", async () => {
    const t = setup();
    const ana = await makeUser(t);
    stubGitHub({ "acme/lib/src/a.ts": lines(10) });
    const postId = await asUser(t, ana).action(api.posts.publishWithSource, {
      body: "Look",
      ...ref("src/a.ts", 2, 3),
      replyToId: null,
    });
    await drain(t);
    const post = await getPost(t, postId);
    expect(post?.sources?.[0]?.code).toBe("line 2\nline 3");
    expect(post?.sources?.[0]?.license).toBe("MIT");
    expect(post?.repoKey).toBe("github:acme/lib");
  });

  it("refuses private repositories", async () => {
    const t = setup();
    const ana = await makeUser(t);
    stubGitHub({ "acme/secret/a.ts": lines(5) }, ["acme/secret"]);
    await expect(
      asUser(t, ana).action(api.posts.publishWithSource, {
        body: "Look",
        ...ref("a.ts", 1, 2, "acme", "secret"),
        replyToId: null,
      }),
    ).rejects.toThrow("Only public repositories can be quoted.");
  });

  it("refuses a short SHA before calling GitHub", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const calls = stubGitHub({ "acme/lib/a.ts": lines(5) });
    await expect(
      asUser(t, ana).action(api.posts.publishWithSource, {
        body: "Look",
        ...ref("a.ts", 1, 2),
        commitSha: "abc123",
        replyToId: null,
      }),
    ).rejects.toThrow("full commit SHA");
    expect(calls).toHaveLength(0);
  });

  it("refuses suspended accounts before calling GitHub", async () => {
    const t = setup();
    const ana = await makeUser(t, { suspendedAt: Date.now() });
    const calls = stubGitHub({ "acme/lib/a.ts": lines(5) });
    await expect(
      asUser(t, ana).action(api.posts.publishWithSource, { body: "Look", ...ref("a.ts", 1, 2), replyToId: null }),
    ).rejects.toThrow("suspended");
    expect(calls).toHaveLength(0);
  });

  it("spends the fetch limit before calling GitHub", async () => {
    const t = setup();
    // A new account gets 40 fetches an hour.
    const ana = await makeUser(t);
    const calls = stubGitHub({});
    for (let i = 0; i < 40; i++) {
      await expect(
        asUser(t, ana).action(api.posts.publishWithSource, { body: "x", ...ref("gone.ts", 1, 1), replyToId: null }),
      ).rejects.toThrow("isn't available");
    }
    const before = calls.length;
    await expect(
      asUser(t, ana).action(api.posts.publishWithSource, { body: "x", ...ref("gone.ts", 1, 1), replyToId: null }),
    ).rejects.toThrow("quoting a lot of code");
    expect(calls.length).toBe(before);
  });
});

describe("publish with several sources", () => {
  it("publishes code from several files and repositories, fetching each file once", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const calls = stubGitHub({ "acme/lib/a.ts": lines(50), "other/kit/b.go": lines(20, "go") });
    const postId = await asUser(t, ana).action(api.posts.publish, {
      body: "Compare",
      sources: [ref("a.ts", 1, 2), ref("a.ts", 10, 12), ref("b.go", 3, 3, "other", "kit")],
      replyToId: null,
      quoteOfId: null,
    });
    const post = await getPost(t, postId);
    expect(post?.sources?.map((s) => s.code)).toEqual(["line 1\nline 2", "line 10\nline 11\nline 12", "go 3"]);
    // The first source's repository is the post's repository.
    expect(post?.repoKey).toBe("github:acme/lib");
    const raw = calls.filter((u) => u.includes("raw.githubusercontent.com"));
    expect(raw).toHaveLength(2);
  });

  it("limits how many sources and lines a post quotes", async () => {
    const t = setup();
    const ana = await makeUser(t);
    stubGitHub({ "acme/lib/a.ts": lines(500) });
    const as = asUser(t, ana);
    const base = { body: "x", replyToId: null, quoteOfId: null };
    await expect(
      as.action(api.posts.publish, { ...base, sources: [1, 2, 3, 4, 5].map((n) => ref("a.ts", n, n)) }),
    ).rejects.toThrow("at most 4");
    await expect(
      as.action(api.posts.publish, { ...base, sources: [ref("a.ts", 1, 120), ref("a.ts", 121, 240)] }),
    ).rejects.toThrow("200 lines");
    await expect(as.action(api.posts.publish, { ...base, sources: [] })).rejects.toThrow("Add some code");
  });

  it("limits the characters of code in total", async () => {
    const t = setup();
    const ana = await makeUser(t);
    // Four excerpts of 50 lines of 130 characters: each fits, together they don't.
    const long = Array.from({ length: 50 }, () => "x".repeat(130)).join("\n");
    stubGitHub({ "acme/lib/a.ts": long, "acme/lib/b.ts": long, "acme/lib/c.ts": long, "acme/lib/d.ts": long });
    await expect(
      asUser(t, ana).action(api.posts.publish, {
        body: "x",
        replyToId: null,
        quoteOfId: null,
        sources: ["a", "b", "c", "d"].map((f) => ref(`${f}.ts`, 1, 50)),
      }),
    ).rejects.toThrow("too much code");
  });

  it("publishes nothing when one source is private", async () => {
    const t = setup();
    const ana = await makeUser(t);
    stubGitHub({ "acme/lib/a.ts": lines(5), "acme/secret/b.ts": lines(5) }, ["acme/secret"]);
    await expect(
      asUser(t, ana).action(api.posts.publish, {
        body: "x",
        replyToId: null,
        quoteOfId: null,
        sources: [ref("a.ts", 1, 2), ref("b.ts", 1, 2, "acme", "secret")],
      }),
    ).rejects.toThrow("Only public repositories");
    const posts = await t.run((ctx) => ctx.db.query("posts").collect());
    expect(posts).toHaveLength(0);
  });
});
