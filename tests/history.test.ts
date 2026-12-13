import { afterEach, describe, expect, test, vi } from "vitest";
import { blameForLines, fromGraphBlame, fromRestCommit, type BlameRange } from "@/lib/history";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/github-user", () => ({ userGithubToken: async () => null, dropUserGithubToken: async () => {} }));

const SHA = "a".repeat(40);
const commit = (sha: string, date: string) => ({
  sha,
  headline: `commit ${sha}`,
  date,
  author: { login: "ana", name: "Ana", avatarUrl: null },
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("history and blame (F44)", () => {
  test("maps a REST commit to its headline, date and author", () => {
    expect(
      fromRestCommit({
        sha: SHA,
        commit: {
          message: "Fix parsing of 1.5h\n\nLonger body",
          author: { name: "Ana Lima", date: "2026-01-01T00:00:00Z" },
          committer: { date: "2026-01-02T00:00:00Z" },
        },
        author: { login: "ana", avatar_url: "https://avatars/ana" },
      }),
    ).toEqual({
      sha: SHA,
      headline: "Fix parsing of 1.5h",
      date: "2026-01-02T00:00:00Z",
      author: { login: "ana", name: "Ana Lima", avatarUrl: "https://avatars/ana" },
    });
    // A commit by an email with no GitHub account.
    expect(
      fromRestCommit({ sha: SHA, commit: { message: "x", author: { name: "Bot" } }, author: null }).author,
    ).toEqual({
      login: null,
      name: "Bot",
      avatarUrl: null,
    });
  });

  test("maps GraphQL blame ranges", () => {
    expect(
      fromGraphBlame([
        {
          startingLine: 1,
          endingLine: 4,
          commit: {
            oid: SHA,
            messageHeadline: "Start",
            committedDate: "2026-01-01T00:00:00Z",
            author: { name: "Ana", user: null },
          },
        },
      ]),
    ).toEqual([
      {
        start: 1,
        end: 4,
        commit: {
          sha: SHA,
          headline: "Start",
          date: "2026-01-01T00:00:00Z",
          author: { login: null, name: "Ana", avatarUrl: null },
        },
      },
    ]);
  });

  test("blame for a selection: clipped, merged per commit, newest first", () => {
    const old = commit("o".repeat(40), "2025-01-01T00:00:00Z");
    const mid = commit("m".repeat(40), "2025-06-01T00:00:00Z");
    const recent = commit("r".repeat(40), "2026-01-01T00:00:00Z");
    const ranges: BlameRange[] = [
      { start: 1, end: 9, commit: old },
      { start: 10, end: 11, commit: recent },
      { start: 12, end: 12, commit: recent },
      { start: 13, end: 15, commit: mid },
      { start: 16, end: 20, commit: recent },
      { start: 21, end: 40, commit: old },
    ];
    expect(blameForLines(ranges, 8, 17)).toEqual([
      {
        commit: recent,
        lines: [
          { start: 10, end: 12 },
          { start: 16, end: 17 },
        ],
      },
      { commit: mid, lines: [{ start: 13, end: 15 }] },
      { commit: old, lines: [{ start: 8, end: 9 }] },
    ]);
    expect(blameForLines(ranges, 50, 60)).toEqual([]);
  });

  test("getBlame refuses a private repository and a missing file", async () => {
    const { getBlame, getFileHistory, GitHubError } = await import("@/lib/github");
    const answer = (repository: unknown) =>
      vi.fn(async () => new Response(JSON.stringify({ data: { repository } }), { status: 200 }));

    vi.stubGlobal("fetch", answer({ isPrivate: true, object: { blame: { ranges: [] } } }));
    await expect(getBlame("acme", "secret", SHA, "a.ts")).rejects.toBeInstanceOf(GitHubError);

    vi.stubGlobal("fetch", answer({ isPrivate: false, object: null }));
    await expect(getBlame("acme", "lib", SHA, "missing.ts")).rejects.toThrow("Not found");

    const ok = answer({
      isPrivate: false,
      object: {
        blame: {
          ranges: [
            {
              startingLine: 1,
              endingLine: 2,
              commit: { oid: SHA, messageHeadline: "Hi", committedDate: "2026-01-01T00:00:00Z", author: null },
            },
          ],
        },
      },
    });
    vi.stubGlobal("fetch", ok);
    expect(await getBlame("acme", "lib", SHA, "src/a.ts")).toHaveLength(1);
    const [, init] = ok.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body)).variables).toEqual({ owner: "acme", repo: "lib", sha: SHA, path: "src/a.ts" });

    // Only full SHAs and safe paths reach GitHub.
    await expect(getBlame("acme", "lib", "main", "a.ts")).rejects.toThrow("Not found");
    await expect(getFileHistory("acme", "lib", SHA, "../etc/passwd")).rejects.toThrow("Not found");
  });
});
