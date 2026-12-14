import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "@/convex/_generated/api";
import { gistToOriginal, parseGistId } from "@/lib/gists";
import { asUser, makeUser, setup } from "./helpers";

const ID = "aa5a315d61ae9438b18d";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("gist links", () => {
  it("finds the id in the forms people paste", () => {
    for (const link of [
      ID,
      `https://gist.github.com/ana/${ID}`,
      `gist.github.com/ana/${ID}#file-tempo-ts`,
      `https://gist.github.com/${ID}`,
      `https://gist.github.com/ana/${ID}/raw/abc/tempo.ts`,
    ]) {
      expect(parseGistId(link)).toBe(ID);
    }
    expect(parseGistId("https://github.com/ana/tempo")).toBeNull();
    expect(parseGistId("https://gist.github.com/ana")).toBeNull();
    expect(parseGistId("not a link")).toBeNull();
  });
});

describe("a gist as your own code", () => {
  const gist = (over: Record<string, unknown> = {}) => ({
    public: true,
    owner: { id: 42, login: "ana" },
    files: { "tempo.ts": { filename: "tempo.ts", content: "export const x = 1;\n", size: 20 } },
    ...over,
  });

  it("takes the first file of your own public gist", () => {
    expect(gistToOriginal(gist(), "42")).toEqual({
      title: "tempo.ts",
      language: "typescript",
      code: "export const x = 1;",
    });
  });

  it("refuses secret gists, other people's and truncated files", () => {
    expect(gistToOriginal(gist({ public: false }), "42")).toEqual({ error: "Only public gists can be imported." });
    expect(gistToOriginal(gist(), "7")).toMatchObject({ error: expect.stringContaining("your own") });
    expect(gistToOriginal(gist({ owner: null }), "42")).toMatchObject({ error: expect.stringContaining("your own") });
    const big = gist({ files: { "a.ts": { filename: "a.ts", content: "x", truncated: true } } });
    expect(gistToOriginal(big, "42")).toMatchObject({ error: expect.stringContaining("too large") });
    expect(gistToOriginal(gist({ files: {} }), "42")).toEqual({ error: "That gist has no text file." });
  });

  it("is read by the server for the signed-in person only", async () => {
    const t = setup();
    const ana = await makeUser(t, { login: "ana" });
    const githubId = (await t.run((ctx) => ctx.db.get(ana)))!.githubId;
    const urls: string[] = [];
    vi.stubGlobal("fetch", async (input: string | URL) => {
      urls.push(String(input));
      return String(input).endsWith(ID)
        ? Response.json(gist({ owner: { id: Number(githubId), login: "ana" } }))
        : new Response("", { status: 404 });
    });
    const read = await asUser(t, ana).action(api.gists.importGist, { link: `https://gist.github.com/ana/${ID}` });
    expect(read.title).toBe("tempo.ts");
    expect(urls).toEqual([`https://api.github.com/gists/${ID}`]);
    await expect(t.action(api.gists.importGist, { link: ID })).rejects.toThrow(/Sign in/);
    await expect(asUser(t, ana).action(api.gists.importGist, { link: "nope" })).rejects.toThrow(/isn't a gist/);
    await expect(asUser(t, ana).action(api.gists.importGist, { link: "bbbbbbbbbbbbbbbbbbbb" })).rejects.toThrow(
      /wasn't found/,
    );
  });
});
