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
