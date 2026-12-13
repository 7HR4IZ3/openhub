import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { postSearchText, userSearchText } from "@/lib/source";
import { asUser, drain, lines, makeUser, page, ref, setup, stubGitHub, type T } from "./helpers";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

async function post(t: T, userId: Id<"users">, body: string) {
  return await asUser(t, userId).mutation(api.posts.createText, { body, quoteOfId: null });
}

async function find(t: T, viewer: Id<"users"> | null, q: string) {
  const as = viewer ? asUser(t, viewer) : t;
  return (await as.query(api.search.posts, { q, paginationOpts: page })).page.map((p) => p._id);
}

describe("search text", () => {
  it("includes repositories and path parts", () => {
    const text = postSearchText("Look", [{ owner: "acme", repo: "lib", path: "src/parse_duration.ts" }]);
    expect(text).toContain("acme/lib");
    expect(text).toContain("parse duration");
    expect(userSearchText("ada-lovelace", "Ada L")).toBe("ada-lovelace ada lovelace Ada L");
  });
});

describe("search", () => {
  it("finds posts and replies, and code by repository", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const ben = await makeUser(t);
    const p = await post(t, ana, "Tokenizers are fun");
    const r = await asUser(t, ben).mutation(api.posts.reply, { postId: p, body: "Tokenizers everywhere" });
    stubGitHub({ "acme/widgets/src/a.ts": lines(5) });
    const code = await asUser(t, ana).action(api.posts.publish, {
      body: "Look",
      sources: [ref("src/a.ts", 1, 2, "acme", "widgets")],
      replyToId: null,
      quoteOfId: null,
    });
    await drain(t);
    expect(new Set(await find(t, null, "tokenizers"))).toEqual(new Set([p, r]));
    expect(await find(t, null, "widgets")).toEqual([code]);
    expect(await find(t, null, "   ")).toEqual([]);
  });

  it("never shows removed, held or blocked posts", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const ben = await makeUser(t);
    const cy = await makeUser(t);
    const gone = await post(t, ana, "Lexer one");
    await post(t, ben, "Lexer two");
    await post(t, cy, "Lexer three https://a.dev https://b.dev https://c.dev https://d.dev");
    await asUser(t, ana).mutation(api.posts.remove, { postId: gone });
    await asUser(t, ben).mutation(api.privacy.block, { userId: ana });
    await drain(t);
    expect(await find(t, ana, "lexer")).toEqual([]);
    expect((await find(t, null, "lexer")).length).toBe(1);
  });

  it("finds people, leaving out suspended accounts and blocks", async () => {
    const t = setup();
    const ana = await makeUser(t, { login: "ada-lovelace", name: "Ada" });
    await makeUser(t, { login: "adam", name: null });
    const sus = await makeUser(t, { login: "adalbert", suspendedAt: Date.now() });
    const blocker = await makeUser(t, { login: "adair" });
    await asUser(t, blocker).mutation(api.privacy.block, { userId: ana });
    const logins = (await asUser(t, ana).query(api.search.people, { q: "@ada" })).map((u) => u.login);
    expect(logins).toContain("ada-lovelace");
    expect(logins).toContain("adam");
    expect(logins).not.toContain("adair");
    expect(logins).not.toContain("adalbert");
    expect(sus).toBeDefined();
    expect((await t.query(api.search.people, { q: "lovelace" })).map((u) => u.login)).toEqual(["ada-lovelace"]);
  });
});
