import { describe, expect, it, vi } from "vitest";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { cleanMentionQuery, insertMention, matchesMention, mentionAt, tagsTooMany } from "@/lib/mentions";
import { asUser, makePost, makeUser, setup, type T } from "./helpers";

vi.mock("server-only", () => ({}));

describe("the @word at the caret", () => {
  const at = (text: string) => mentionAt(text.replace("|", ""), text.indexOf("|"));

  it("finds what follows @ up to the caret, even nothing yet", () => {
    expect(at("hi @an|")).toEqual({ start: 3, query: "an" });
    expect(at("@|")).toEqual({ start: 0, query: "" });
    expect(at("(@ana-l|) ok")).toEqual({ start: 1, query: "ana-l" });
    expect(at("@an|a later")).toEqual({ start: 0, query: "an" });
    expect(at("line\n@bo|")).toEqual({ start: 5, query: "bo" });
  });

  it("ignores emails, paths, a space before the caret and code", () => {
    expect(at("me@ana|")).toBeNull();
    expect(at("a/@ana|")).toBeNull();
    expect(at("@ana |")).toBeNull();
    expect(at("no at|")).toBeNull();
    expect(at("`@an|")).toBeNull();
    expect(at("```\n@an|")).toBeNull();
    expect(at("```\nx\n```\n@an|")).toEqual({ start: 10, query: "an" });
    expect(at("`x` @an|")).toEqual({ start: 4, query: "an" });
    expect(at("@-a|")).toBeNull();
    expect(at(`@${"a".repeat(40)}|`)).toBeNull();
  });
});

describe("inserting a login", () => {
  it("replaces the whole @word and adds a space unless one follows", () => {
    expect(insertMention("hi @an", 3, "ana")).toEqual({ text: "hi @ana ", caret: 8 });
    expect(insertMention("@an there", 0, "ana")).toEqual({ text: "@ana there", caret: 5 });
    expect(insertMention("@anxyz, ok", 0, "ana")).toEqual({ text: "@ana , ok", caret: 5 });
    expect(insertMention("@", 0, "bo-lee")).toEqual({ text: "@bo-lee ", caret: 8 });
  });
});

describe("matching", () => {
  it("cleans the query and matches login and name words by prefix", () => {
    expect(cleanMentionQuery("@Ana")).toBe("ana");
    expect(cleanMentionQuery("a b")).toBeNull();
    expect(cleanMentionQuery("")).toBe("");
    expect(matchesMention("an", "Ana", null)).toBe(true);
    expect(matchesMention("lim", "ana", "Ana Lima")).toBe(true);
    expect(matchesMention("lee", "bo-lee", null)).toBe(true);
    expect(matchesMention("ma", "ana", "Ana Lima")).toBe(false);
    expect(matchesMention("", "x", null)).toBe(true);
  });

  it("says when a text tags more people than a post notifies", () => {
    const tags = (n: number) => Array.from({ length: n }, (_, i) => `@p${i}`).join(" ");
    expect(tagsTooMany(tags(10))).toBe(false);
    expect(tagsTooMany(tags(11))).toBe(true);
    expect(tagsTooMany(`${tags(10)} @p0 @P1`)).toBe(false);
  });
});

async function follow(t: T, followerId: Id<"users">, followeeId: Id<"users">) {
  await t.run((ctx) => ctx.db.insert("follows", { followerId, followeeId }));
}

const suggest = (
  t: T,
  viewer: Id<"users">,
  q: string,
  ctx: Partial<Record<"replyToId" | "quoteOfId", Id<"posts">>> = {},
) =>
  asUser(t, viewer).query(api.mentions.suggest, {
    q,
    replyToId: ctx.replyToId ?? null,
    quoteOfId: ctx.quoteOfId ?? null,
    collectionId: null,
  });

describe("mentions.suggest", () => {
  it("puts the conversation first: the parent's author, the root's, who they named, then recent repliers", async () => {
    const t = setup();
    const me = await makeUser(t, { login: "me" });
    const root = await makeUser(t, { login: "rootie" });
    const parent = await makeUser(t, { login: "parent" });
    const named = await makeUser(t, { login: "named" });
    const early = await makeUser(t, { login: "early" });
    const late = await makeUser(t, { login: "late" });
    await makeUser(t, { login: "stranger" });
    const rootId = await makePost(t, root);
    await makePost(t, early, { isReply: true, replyToId: rootId, rootId });
    const parentId = await makePost(t, parent, { isReply: true, replyToId: rootId, rootId, body: "cc @named" });
    await makePost(t, late, { isReply: true, replyToId: parentId, rootId });
    await makePost(t, me, { isReply: true, replyToId: rootId, rootId });
    void named;
    const out = await suggest(t, me, "", { replyToId: parentId });
    expect(out.map((s) => s.login)).toEqual(["parent", "rootie", "named", "late", "early"]);
    expect(out.every((s) => s.group === "thread")).toBe(true);
  });

  it("leaves out held and removed replies, suspended people, and blocks either way", async () => {
    const t = setup();
    const me = await makeUser(t);
    const root = await makeUser(t, { login: "rootie" });
    const held = await makeUser(t, { login: "held" });
    const gone = await makeUser(t, { login: "gone" });
    const sus = await makeUser(t, { login: "sus", suspendedAt: Date.now() });
    const blocker = await makeUser(t, { login: "blocker" });
    const blocked = await makeUser(t, { login: "blocked" });
    const rootId = await makePost(t, root);
    const reply = (author: Id<"users">, extra = {}) =>
      makePost(t, author, { isReply: true, replyToId: rootId, rootId, ...extra });
    await reply(held, { heldAt: Date.now() });
    await reply(gone, { removedAt: Date.now(), removedReason: "author" });
    await reply(sus);
    await reply(blocker);
    await reply(blocked);
    await asUser(t, blocker).mutation(api.privacy.block, { userId: me });
    await asUser(t, me).mutation(api.privacy.block, { userId: blocked });
    const out = await suggest(t, me, "", { replyToId: rootId });
    expect(out.map((s) => s.login)).toEqual(["rootie"]);
  });

  it("gives nothing from a thread the viewer can't see", async () => {
    const t = setup();
    const me = await makeUser(t);
    const author = await makeUser(t, { login: "author" });
    const hidden = await makePost(t, author, { heldAt: Date.now() });
    expect(await suggest(t, me, "", { replyToId: hidden })).toEqual([]);
  });

  it("filters by what was typed, then people followed, then anyone; eight at most", async () => {
    const t = setup();
    const me = await makeUser(t);
    const root = await makeUser(t, { login: "ana-root" });
    const rootId = await makePost(t, root);
    await makeUser(t, { login: "bob" });
    const friend = await makeUser(t, { login: "anabelle" });
    await follow(t, me, friend);
    for (let i = 0; i < 10; i++) await makeUser(t, { login: `ana${i}` });
    const out = await suggest(t, me, "@ana", { replyToId: rootId });
    expect(out).toHaveLength(8);
    expect(out[0]).toMatchObject({ login: "ana-root", group: "thread" });
    expect(out[1]).toMatchObject({ login: "anabelle", group: "following" });
    expect(out.slice(2).every((s) => s.group === "other" && s.login.startsWith("ana"))).toBe(true);
    expect(out.some((s) => s.login === "bob")).toBe(false);
  });

  it("with nothing typed outside a reply, suggests the people followed most recently", async () => {
    const t = setup();
    const me = await makeUser(t);
    const a = await makeUser(t, { login: "first" });
    const b = await makeUser(t, { login: "second" });
    await follow(t, me, a);
    await follow(t, me, b);
    expect((await suggest(t, me, "")).map((s) => [s.login, s.group])).toEqual([
      ["second", "following"],
      ["first", "following"],
    ]);
  });

  it("a quote's author comes first, with their role in the repository", async () => {
    const t = setup();
    const me = await makeUser(t);
    const maint = await makeUser(t, { login: "maint" });
    const quoted = await makePost(t, maint, { repoKey: "github:acme/lib" });
    await t.run((ctx) =>
      ctx.db.insert("repoRoles", { repoKey: "github:acme/lib", userId: maint, role: "owner", checkedAt: Date.now() }),
    );
    expect(await suggest(t, me, "", { quoteOfId: quoted })).toEqual([
      { login: "maint", name: null, avatarUrl: null, group: "thread", role: { role: "owner", repo: "acme/lib" } },
    ]);
  });

  it("is empty when signed out or for a query that can't be a login", async () => {
    const t = setup();
    const me = await makeUser(t);
    await makeUser(t, { login: "ana" });
    expect(
      await t.query(api.mentions.suggest, { q: "ana", replyToId: null, quoteOfId: null, collectionId: null }),
    ).toEqual([]);
    expect(await suggest(t, me, "an a")).toEqual([]);
  });
});
