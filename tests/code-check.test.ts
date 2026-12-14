import { afterEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { changedRanges, checkLines, shouldAlert } from "@/lib/code-check";
import { repoKey } from "@/lib/source";
import { asUser, lines, makeUser, setup, type T } from "./helpers";

const OLD = "a".repeat(40);
const NEW = "b".repeat(40);

describe("checking saved lines", () => {
  const file = lines(30);
  const saved = { startLine: 10, endLine: 12, code: "line 10\nline 11\nline 12" };

  it("finds lines the same, moved, edited, gone or deleted", () => {
    expect(checkLines(saved, file)).toEqual({ status: "same", current: null });
    // Two lines added above: the same lines, two further down.
    const moved = ["new a", "new b", ...file.split("\n")].join("\n");
    expect(checkLines(saved, moved)).toEqual({
      status: "moved",
      current: { startLine: 12, endLine: 14, code: saved.code },
    });
    // An edit inside: found by the first and last lines, even after a shift.
    const edited = ["x", ...file.split("\n")].join("\n").replace("line 11", "line eleven\nline 11b");
    expect(checkLines(saved, edited)).toEqual({
      status: "changed",
      current: { startLine: 11, endLine: 14, code: "line 10\nline eleven\nline 11b\nline 12" },
    });
    // Nothing recognisable: the same place, as it is now.
    expect(checkLines(saved, lines(30, "row")).current).toEqual({
      startLine: 10,
      endLine: 12,
      code: "row 10\nrow 11\nrow 12",
    });
    expect(checkLines(saved, lines(5, "row"))).toEqual({ status: "changed", current: null });
    expect(checkLines(saved, null)).toEqual({ status: "deleted", current: null });
  });

  it("compares several ranges where they were", () => {
    const ranges = {
      startLine: 2,
      endLine: 6,
      code: "line 2\nline 6",
      ranges: [
        { start: 2, end: 2 },
        { start: 6, end: 6 },
      ],
    };
    expect(checkLines(ranges, file).status).toBe("same");
    expect(checkLines(ranges, file.replace("line 6", "six")).status).toBe("changed");
  });

  it("marks the current lines that differ", () => {
    const current = { startLine: 11, endLine: 14, code: "line 10\nline eleven\nline 11b\nline 12" };
    expect(changedRanges(saved.code, current)).toEqual([{ start: 12, end: 13 }]);
  });

  it("alerts once per change", () => {
    const changed = { status: "changed" as const, current: { startLine: 1, endLine: 1, code: "a" } };
    expect(shouldAlert(null, changed)).toBe(true);
    expect(shouldAlert(changed, changed)).toBe(false);
    expect(shouldAlert(changed, { ...changed, current: { ...changed.current, code: "b" } })).toBe(true);
    expect(shouldAlert(null, { status: "moved", current: changed.current })).toBe(false);
    expect(shouldAlert(changed, { status: "deleted", current: null })).toBe(true);
    expect(shouldAlert(null, { status: "same", current: null })).toBe(false);
  });
});

/** A fake GitHub: repositories (public or private) with a branch head and files at that head. */
function stubRepos(repos: Record<string, { private?: boolean; head: string; files: Record<string, string> }>) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (input: string | URL) => {
    const url = String(input);
    calls.push(url);
    const repo = url.match(/^https:\/\/api\.github\.com\/repos\/([^/]+\/[^/]+)$/);
    if (repo) {
      const r = repos[repo[1]!];
      return r ? Response.json({ private: !!r.private, default_branch: "main" }) : new Response("", { status: 404 });
    }
    const head = url.match(/^https:\/\/api\.github\.com\/repos\/([^/]+\/[^/]+)\/commits\/main$/);
    if (head) {
      const r = repos[head[1]!];
      return r ? Response.json({ sha: r.head }) : new Response("", { status: 404 });
    }
    const raw = url.match(/^https:\/\/raw\.githubusercontent\.com\/([^/]+\/[^/]+)\/([0-9a-f]{40})\/(.+)$/);
    if (raw) {
      const r = repos[raw[1]!];
      const text = r && !r.private ? r.files[`${raw[2]}:${decodeURIComponent(raw[3]!)}`] : undefined;
      return text === undefined ? new Response("", { status: 404 }) : new Response(text);
    }
    return new Response("", { status: 404 });
  });
  return calls;
}

async function saveSnippet(t: T, ownerId: Id<"users">, repo: string, path: string, start: number, end: number) {
  const [owner, name] = repo.split("/") as [string, string];
  return await t.run((ctx) =>
    ctx.db.insert("snippets", {
      ownerId,
      source: {
        kind: "lines",
        provider: "github",
        owner,
        repo: name,
        commitSha: OLD,
        ref: "main",
        path,
        startLine: start,
        endLine: end,
        language: "typescript",
        code: Array.from({ length: end - start + 1 }, (_, i) => `line ${start + i}`).join("\n"),
        license: null,
      },
      repoKey: repoKey(owner, name),
      note: null,
      forkOf: null,
    }),
  );
}

const notes = (t: T) => t.run((ctx) => ctx.db.query("notifications").collect());

describe("the daily check", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("notifies once for changed, deleted and private code, and checks only what moved", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const changed = await saveSnippet(t, ana, "acme/lib", "a.ts", 2, 3);
    const same = await saveSnippet(t, ana, "acme/lib", "b.ts", 1, 2);
    const deleted = await saveSnippet(t, ana, "acme/lib", "gone.ts", 1, 1);
    const hidden = await saveSnippet(t, ana, "acme/secret", "a.ts", 1, 1);
    const pinned = await saveSnippet(t, ana, "dee/still", "a.ts", 1, 1);
    const calls = stubRepos({
      "acme/lib": {
        head: NEW,
        files: { [`${NEW}:a.ts`]: lines(5).replace("line 3", "line three"), [`${NEW}:b.ts`]: lines(5) },
      },
      "acme/secret": { private: true, head: NEW, files: {} },
      "dee/still": { head: OLD, files: {} },
    });

    expect(await t.action(internal.codeChecks.run, {})).toMatchObject({ checked: 5, alerts: 3 });
    const checks = await t.run((ctx) => ctx.db.query("snippetChecks").collect());
    const status = Object.fromEntries(checks.map((c) => [c.snippetId, c.status]));
    expect(status).toEqual({
      [changed]: "changed",
      [same]: "same",
      [deleted]: "deleted",
      [hidden]: "unavailable",
      [pinned]: "same",
    });
    // A head that hasn't moved needs no file; the private repository's files are never asked for.
    expect(calls.filter((u) => u.includes("raw.githubusercontent.com"))).toHaveLength(3);
    expect(calls.some((u) => u.includes("dee/still/") && u.includes("raw."))).toBe(false);
    expect((await notes(t)).map((n) => [n.kind, n.snippetId, n.actorIds.length])).toHaveLength(3);

    // The same head again: nothing new to say, no files fetched, and the private one isn't asked about.
    calls.length = 0;
    expect(await t.action(internal.codeChecks.run, {})).toMatchObject({ checked: 4, alerts: 0 });
    expect(calls.filter((u) => u.includes("raw.githubusercontent.com"))).toEqual([]);
    expect(calls.some((u) => u.includes("acme/secret"))).toBe(false);

    // The owner sees the alert with its snippet, and the change page shows both versions.
    const list = await asUser(t, ana).query(api.notifications.list, {
      mentions: false,
      paginationOpts: { numItems: 10, cursor: null },
    });
    expect(list.page.map((n) => n.snippet?.status).sort()).toEqual(["changed", "deleted", "unavailable"]);
    const page = await asUser(t, ana).query(api.codeChecks.get, { snippetId: changed });
    expect(page?.check?.current).toEqual({ startLine: 2, endLine: 3, code: "line 2\nline three" });
    const other = await makeUser(t);
    expect(await asUser(t, other).query(api.codeChecks.get, { snippetId: changed })).toBeNull();
    const library = await asUser(t, ana).query(api.snippets.list, {
      repoKey: null,
      paginationOpts: { numItems: 10, cursor: null },
    });
    expect(library.page.find((s) => s._id === same)?.change).toBeNull();
    expect(library.page.find((s) => s._id === changed)?.change).toBe("changed");

    // Saving again fetches the lines at the checked commit and clears the change.
    await asUser(t, ana).action(api.codeChecks.resave, { snippetId: changed });
    const resaved = await t.run((ctx) => ctx.db.get(changed));
    expect([resaved?.source.commitSha, resaved?.source.code]).toEqual([NEW, "line 2\nline three"]);
    expect((await asUser(t, ana).query(api.codeChecks.get, { snippetId: changed }))?.check).toBeNull();
    await expect(asUser(t, ana).action(api.codeChecks.resave, { snippetId: deleted })).rejects.toThrow(/nothing newer/);
  });

  it("stops at the call cap, oldest first, and respects the alert switch", async () => {
    const t = setup();
    const ana = await makeUser(t);
    await asUser(t, ana).mutation(api.users.setAlert, { kind: "code_changed", on: false });
    const first = await saveSnippet(t, ana, "acme/one", "a.ts", 1, 1);
    const second = await saveSnippet(t, ana, "acme/two", "a.ts", 1, 1);
    stubRepos({
      "acme/one": { head: NEW, files: { [`${NEW}:a.ts`]: "changed" } },
      "acme/two": { head: NEW, files: { [`${NEW}:a.ts`]: "changed" } },
    });
    // Three calls cover one repository (repository, head, file).
    expect(await t.action(internal.codeChecks.run, { maxCalls: 3 })).toMatchObject({ checked: 1, calls: 3 });
    expect(await notes(t)).toEqual([]);
    // The one not reached goes first the next time.
    const before = await t.run((ctx) => ctx.db.query("snippetChecks").collect());
    const done = before[0]!.snippetId;
    expect([first, second]).toContain(done);
    await t.action(internal.codeChecks.run, { maxCalls: 3 });
    const after = await t.run((ctx) => ctx.db.query("snippetChecks").collect());
    expect(after.map((c) => c.snippetId).sort()).toEqual([first, second].sort());
    expect(await asUser(t, ana).query(api.users.alerts, {})).toEqual({ off: ["code_changed"] });
  });

  it("forgets a snippet's check when it is deleted or saved again", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const id = await saveSnippet(t, ana, "acme/lib", "a.ts", 1, 1);
    stubRepos({ "acme/lib": { head: NEW, files: { [`${NEW}:a.ts`]: "changed" } } });
    await t.action(internal.codeChecks.run, {});
    await asUser(t, ana).mutation(api.snippets.remove, { snippetId: id });
    expect(await t.run((ctx) => ctx.db.query("snippetChecks").collect())).toEqual([]);
    // Its alert disappears with it.
    const list = await asUser(t, ana).query(api.notifications.list, {
      mentions: false,
      paginationOpts: { numItems: 10, cursor: null },
    });
    expect(list.page).toEqual([]);
  });
});
