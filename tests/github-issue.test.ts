import { describe, expect, it } from "vitest";
import { issueBody, issueRepo, issueTitle, MAX_ISSUE_URL, newIssueUrl, type IssuePost } from "@/lib/github-issue";

const SHA = "3f2a9c1d4e5b6a7c8d9e0f1a2b3c4d5e6f7a8b9c";
const lines = (over: Partial<IssuePost["sources"][number]> = {}) => ({
  owner: "ana",
  repo: "tempo",
  commitSha: SHA,
  path: "src/queue.ts",
  startLine: 10,
  endLine: 14,
  ...over,
});
const post = (over: Partial<IssuePost> = {}): IssuePost => ({
  url: "https://openhub.dev/posts/p1",
  body: "## Why does `drain` skip the last task?\nIt looks off by one.",
  sources: [lines()],
  diff: null,
  ...over,
});

describe("opening a GitHub issue from a post", () => {
  it("titles it with the post's first line, without Markdown", () => {
    expect(issueTitle(post().body, "x")).toBe("Why does drain skip the last task?");
    expect(issueTitle("\n\n", "src/queue.ts")).toBe("About src/queue.ts");
    const long = issueTitle("a".repeat(200), "x");
    expect(long).toHaveLength(80);
    expect(long.endsWith("…")).toBe(true);
  });

  it("links the post and each quoted range at its commit", () => {
    const body = issueBody(
      post({
        sources: [
          lines({
            startLine: 4,
            endLine: 19,
            ranges: [
              { start: 4, end: 7 },
              { start: 15, end: 19 },
            ],
          }),
          lines({ owner: "kenji", repo: "other", path: "a.ts" }),
        ],
      }),
    );
    expect(body).toBe(
      [
        "From a discussion on OpenHub: https://openhub.dev/posts/p1",
        `https://github.com/ana/tempo/blob/${SHA}/src/queue.ts#L4-L7\nhttps://github.com/ana/tempo/blob/${SHA}/src/queue.ts#L15-L19`,
      ].join("\n\n"),
    );
  });

  it("carries a suggested change as a code block, and a diff post's change", () => {
    const suggested = issueBody(post({ sources: [lines({ proposed: "const x = 1;" })] }));
    expect(suggested).toContain("Suggested replacement for src/queue.ts#L10-L14:\n\n```\nconst x = 1;\n```");
    const diff = issueBody(
      post({ sources: [], diff: { owner: "ana", repo: "tempo", baseSha: "a1", headSha: "b2", path: "x.ts" } }),
    );
    expect(diff).toContain("The change to x.ts: https://github.com/ana/tempo/compare/a1...b2");
  });

  it("opens the repository's new-issue form, and only for posts about a repository", () => {
    const url = new URL(newIssueUrl(post())!);
    expect(url.origin + url.pathname).toBe("https://github.com/ana/tempo/issues/new");
    expect(url.searchParams.get("title")).toBe("Why does drain skip the last task?");
    expect(url.searchParams.get("body")).toContain("https://openhub.dev/posts/p1");
    expect(newIssueUrl(post({ sources: [], diff: null }))).toBeNull();
    expect(issueRepo(post({ sources: [] }))).toBeNull();
  });

  it("drops what doesn't fit in a URL", () => {
    const huge = newIssueUrl(post({ sources: [lines({ proposed: "x".repeat(10_000) })] }))!;
    expect(huge.length).toBeLessThanOrEqual(MAX_ISSUE_URL);
    expect(new URL(huge).searchParams.get("body")).toContain(`/blob/${SHA}/src/queue.ts#L10-L14`);
  });
});
