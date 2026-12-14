import { describe, expect, it } from "vitest";
import { api } from "@/convex/_generated/api";
import { asUser, makeUser, setup } from "./helpers";

describe("users.member (F53)", () => {
  it("finds a GitHub account on OpenHub by login, any case", async () => {
    const t = setup();
    const ana = await makeUser(t, { login: "Ana" });
    expect(await t.query(api.users.member, { login: "ana" })).toEqual({
      userId: ana,
      login: "Ana",
      viewerFollows: false,
      followable: true,
    });
    expect(await t.query(api.users.member, { login: "nobody" })).toBeNull();
  });

  it("hides suspended accounts", async () => {
    const t = setup();
    await makeUser(t, { login: "gone", suspendedAt: Date.now() });
    expect(await t.query(api.users.member, { login: "gone" })).toBeNull();
  });

  it("says whether the viewer follows them, and can't follow themself or someone blocked", async () => {
    const t = setup();
    const ana = await makeUser(t, { login: "ana" });
    const bo = await makeUser(t, { login: "bo" });
    const cy = await makeUser(t, { login: "cy" });
    await asUser(t, bo).mutation(api.social.follow, { userId: ana });
    expect(await asUser(t, bo).query(api.users.member, { login: "ana" })).toMatchObject({
      viewerFollows: true,
      followable: true,
    });
    expect(await asUser(t, ana).query(api.users.member, { login: "ana" })).toMatchObject({ followable: false });
    await asUser(t, ana).mutation(api.privacy.block, { userId: cy });
    expect(await asUser(t, cy).query(api.users.member, { login: "ana" })).toMatchObject({ followable: false });
    expect(await asUser(t, ana).query(api.users.member, { login: "cy" })).toMatchObject({ followable: false });
  });
});
