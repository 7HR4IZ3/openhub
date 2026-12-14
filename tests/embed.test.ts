import { describe, expect, it } from "vitest";
import type { PostView } from "@/convex/model";
import { embedBodyHtml, embedCode, embedPostHtml, embedUnavailableHtml, shareMeta } from "@/lib/embed";

const O = "https://openhub.dev";

function post(o: Partial<PostView> = {}): PostView {
  return {
    _id: "p1",
    createdAt: Date.UTC(2026, 11, 13),
    body: "Hello",
    sources: [],
    isReply: false,
    replyToId: null,
    rootId: null,
    replyToLogin: null,
    reactionCounts: { like: 2, til: 0, bug: 0, clean: 0, wow: 0 },
    reactionTotal: 2,
    replyCount: 1,
    repostCount: 0,
    quoteCount: 0,
    threadIndex: null,
    threadCount: 0,
    question: false,
    acceptedReplyId: null,
    anchor: null,
    anchorExcerpt: null,
    anchorCounts: [],
    quoted: null,
    author: { _id: "u1", login: "ada", name: "Ada <L>", avatarUrl: null, joinedAt: 0 },
    viewerReaction: null,
    viewerBookmarked: false,
    viewerReposted: false,
    held: false,
    viewerIsAuthor: false,
    removed: null,
    pinned: false,
    editedAt: null,
    diff: null,
    images: [],
    poll: null,
    ...o,
  } as PostView;
}

describe("embed code", () => {
  it("is an iframe and the resize script on our origin", () => {
    const code = embedCode(O, "abc");
    expect(code).toContain(`src="${O}/embed/posts/abc"`);
    expect(code).toContain("data-openhub-embed");
    expect(code).toContain(`<script async src="${O}/embed.js"></script>`);
  });
});

describe("embed body", () => {
  it("keeps the post subset and drops the rest", () => {
    const html = embedBodyHtml("**bold** <script>alert(1)</script>\n\n# Title\n\n![x](https://e.x/i.png)", O);
    expect(html).toContain("<strong>bold</strong>");
    expect(html).not.toContain("<script");
    expect(html).not.toContain("<h1");
    expect(html).not.toContain("<img");
    expect(html).toContain("Title");
  });

  it("links mentions and hashtags to OpenHub, outside the frame", () => {
    const html = embedBodyHtml("hi @ada about #rust", O);
    expect(html).toContain(`href="${O}/u/ada"`);
    expect(html).toContain(`href="${O}/t/rust"`);
    expect(html).toContain('target="_blank"');
  });

  it("opens GitHub code in the reader and refuses script links", () => {
    const html = embedBodyHtml("https://github.com/a/b/blob/main/x.rs#L3-L9 and [x](javascript:alert(1))", O);
    expect(html).toContain(`href="${O}/repos/a/b/blob/main/x.rs#L3-L9"`);
    expect(html).toContain("<code>a/b/x.rs#L3-L9</code>");
    expect(html).not.toContain("javascript:");
  });
});

describe("embed link previews", () => {
  const meta = (html: string, key: string) =>
    new RegExp(`<meta (?:property|name)="${key}" content="([^"]*)">`).exec(html)?.[1] ?? null;

  it("unfurls into the post's share card, with the post as the canonical page", () => {
    const html = embedPostHtml(post({ body: 'Look at **this** & "<that"' }), {
      origin: O,
      codeHtml: null,
      theme: null,
    });
    expect(html).toContain(`<link rel="canonical" href="${O}/posts/p1">`);
    expect(meta(html, "twitter:card")).toBe("summary_large_image");
    expect(meta(html, "og:image")).toBe(`${O}/embed/posts/p1/image`);
    expect(meta(html, "twitter:image")).toBe(`${O}/embed/posts/p1/image`);
    expect(meta(html, "og:url")).toBe(`${O}/posts/p1`);
    expect(meta(html, "og:title")).toBe("@ada");
    expect(meta(html, "og:description")).toBe("Look at this &amp; &quot;&lt;that&quot;");
    // The tags sit in the head, before the page's own content.
    expect(html.indexOf("og:image")).toBeLessThan(html.indexOf("</head>"));
  });

  it("describes a post with only code by its lines and file", () => {
    const tags = shareMeta(
      post({
        body: "",
        sources: [
          {
            kind: "lines",
            provider: "github",
            owner: "t3",
            repo: "stripe",
            commitSha: "f".repeat(40),
            ref: "main",
            path: "README.md",
            startLine: 30,
            endLine: 45,
            language: "markdown",
            code: "x",
            license: null,
          },
        ],
      }),
      O,
    );
    expect(meta(tags, "og:title")).toBe("@ada on t3/stripe");
    expect(meta(tags, "og:description")).toBe("Lines 30–45 of README.md in t3/stripe");
  });

  it("sends a visitor who opens it on its own to the post, but not a frame", () => {
    const html = embedPostHtml(post(), { origin: O, codeHtml: null, theme: null });
    expect(html).toContain(`<script>if(window.top===window.self)location.replace("${O}/posts/p1")</script>`);
  });

  it("gives an unavailable post no card", () => {
    expect(embedUnavailableHtml(O, null)).not.toContain("og:image");
  });
});

describe("embed page", () => {
  it("escapes names and shows counts and the code's coordinates", () => {
    const html = embedPostHtml(
      post({
        sources: [
          {
            kind: "lines",
            provider: "github",
            owner: "a",
            repo: "b",
            commitSha: "f".repeat(40),
            ref: "main",
            path: "src/<x>.ts",
            startLine: 3,
            endLine: 4,
            language: "typescript",
            code: "let a = 1;\nlet b = '<b>';",
            license: "MIT",
          },
        ],
      }),
      { origin: O, codeHtml: null, theme: null },
    );
    expect(html).toContain("Ada &lt;L&gt;");
    expect(html).not.toContain("Ada <L>");
    expect(html).toContain("src/&lt;x&gt;.ts");
    expect(html).toContain("'&lt;b&gt;'");
    expect(html).toContain("lines 3–4");
    expect(html).toContain(`${O}/posts/p1`);
  });

  it("hides poll counts until they're public", () => {
    const open = embedPostHtml(
      post({
        poll: {
          options: [
            { text: "A", votes: null, source: null },
            { text: "B", votes: null, source: null },
          ],
          total: 3,
          closesAt: 0,
          closed: false,
          viewerVote: null,
        },
      }),
      { origin: O, codeHtml: null, theme: null },
    );
    expect(open).not.toContain("%</span>");
    expect(open).toContain("Vote on OpenHub");
  });

  it("links each poll option's code by file and lines, escaped", () => {
    const html = embedPostHtml(
      post({
        poll: {
          options: [
            {
              text: "This",
              votes: null,
              source: {
                kind: "lines",
                provider: "github",
                owner: "a",
                repo: "b",
                commitSha: "f".repeat(40),
                ref: "main",
                path: "src/<y>.ts",
                startLine: 7,
                endLine: 9,
                language: "typescript",
                code: "x",
                license: null,
              },
            },
            { text: "That", votes: null, source: null },
          ],
          total: 0,
          closesAt: 0,
          closed: false,
          viewerVote: null,
        },
      }),
      { origin: O, codeHtml: null, theme: null },
    );
    expect(html.match(/class="ocode"/g)).toHaveLength(1);
    expect(html).toContain("a/b · src/&lt;y&gt;.ts · lines 7–9");
    expect(html).toContain(`href="${O}/repos/a/b/blob/${"f".repeat(40)}/src/`);
  });

  it("can be forced into a theme, and has an unavailable form", () => {
    expect(embedPostHtml(post(), { origin: O, codeHtml: null, theme: "dark" })).toContain(
      '<html lang="en" class="dark">',
    );
    expect(embedUnavailableHtml(O, null)).toContain("This post is unavailable.");
  });
});
