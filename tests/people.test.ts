import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { rankCandidates, reasonText } from "@/convex/people";
import { repoKey } from "@/lib/source";
import { asUser, makePost, makeUser, setup, type T } from "./helpers";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

async function followRepo(t: T, userId: Id<"users">, owner: string, repo: string) {
  await t.run(async (ctx) => {
    const key = repoKey(owner, repo);
    await ctx.db.insert("repoStats", { repoKey: key, owner, repo, followerCount: 1 });
    await ctx.db.insert("repoFollows", { userId, repoKey: key });
  });
}

const names = async (t: T, viewer: Id<"users">) =>
  (await asUser(t, viewer).query(api.people.suggested, { limit: 10 })).map((s) => `${s.user.login}: ${s.reason}`);

describe("suggested people", () => {
  it("suggests maintainers, posters and people you engage with, ranked", async () => {
    const t = setup();
    const me = await makeUser(t, { login: "me" });
    const acme = await makeUser(t, { login: "acme" });
    const poster = await makeUser(t, { login: "poster" });
    const liked = await makeUser(t, { login: "liked" });
    const rusty = await makeUser(t, { login: "rusty" });
    await followRepo(t, me, "acme", "lib");
    await makePost(t, poster, { repoKey: repoKey("acme", "lib") });
    await makePost(t, acme, { repoKey: repoKey("acme", "lib") });
    const p = await makePost(t, liked);
    await asUser(t, me).mutation(api.social.react, { postId: p, kind: "like" });
    await asUser(t, me).mutation(api.tags.follow, { tag: "t:rust" });
    await asUser(t, rusty).mutation(api.posts.createText, { body: "Lifetimes #rust" });

    expect(await names(t, me)).toEqual([
      "acme: Maintains acme/lib",
      "poster: Posts about acme/lib",
      "rusty: Posts about rust",
      "liked: You react to their posts",
    ]);
    expect(await t.query(api.people.suggested, { limit: 3 })).toEqual([]);
  });

  it("leaves out yourself, people you follow, block, mute or dismissed, and suspended accounts", async () => {
    const t = setup();
    const me = await makeUser(t, { login: "me" });
    const logins = ["followed", "blocked", "blocker", "muted", "dismissed", "suspended", "kept"];
    const ids: Record<string, Id<"users">> = {};
    for (const login of logins) ids[login] = await makeUser(t, { login });
    await followRepo(t, me, "acme", "lib");
    for (const login of logins) await makePost(t, ids[login]!, { repoKey: repoKey("acme", "lib") });
    await makePost(t, me, { repoKey: repoKey("acme", "lib") });
    const as = asUser(t, me);
    await as.mutation(api.social.follow, { userId: ids.followed! });
    await as.mutation(api.privacy.block, { userId: ids.blocked! });
    await asUser(t, ids.blocker!).mutation(api.privacy.block, { userId: me });
    await as.mutation(api.privacy.muteUser, { userId: ids.muted!, muted: true });
    await as.mutation(api.people.dismiss, { userId: ids.dismissed! });
    await t.run((ctx) => ctx.db.patch(ids.suspended!, { suspendedAt: Date.now() }));
    expect(await names(t, me)).toEqual(["kept: Posts about acme/lib"]);
  });

  it("ranks by weighted reasons, then followers", () => {
    const ranked = rankCandidates([
      { id: "a", reasons: [{ kind: "reacted" }], followerCount: 900 },
      { id: "b", reasons: [{ kind: "reacted" }], followerCount: 10 },
      { id: "c", reasons: [{ kind: "replied" }], followerCount: 0 },
      { id: "d", reasons: [{ kind: "maintains", repo: "x/y" }], followerCount: 0 },
      {
        id: "e",
        reasons: [{ kind: "postsAbout", repo: "x/y" }, { kind: "reacted" }, { kind: "replied" }],
        followerCount: 0,
      },
    ]);
    expect(ranked.map((c) => c.id)).toEqual(["e", "d", "c", "a", "b"]);
    expect(reasonText([{ kind: "reacted" }, { kind: "postsAboutTag", tag: "l:go" }])).toBe("Posts about go");
  });
});
