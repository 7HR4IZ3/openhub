import Link from "next/link";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { describe, expect, test } from "vitest";
import { PostBody } from "@/components/posts/post-body";
import { POST_ELEMENTS, remarkLinks, shortLabel } from "@/lib/post-markdown";
import { parsePostText, safeUrl } from "@/lib/post-text";
import { readerUrlForGitHub } from "@/lib/source";

/** The renderer PostBody used before: react-markdown with remark-gfm, kept here as the reference. */
function reference(text: string): string {
  const a = ({ href, children }: { href?: string; children?: ReactNode }) => {
    if (href?.startsWith("/u/") || href?.startsWith("/t/"))
      return createElement(Link, { href, className: "font-medium" }, children);
    const reader = href ? readerUrlForGitHub(href) : null;
    if (reader)
      return createElement(
        Link,
        { href: reader },
        children === href
          ? createElement("span", { className: "font-mono text-[0.85em]" }, shortLabel(reader))
          : children,
      );
    return createElement("a", { href, target: "_blank", rel: "noopener noreferrer nofollow ugc" }, children);
  };
  return renderToStaticMarkup(
    createElement(
      "div",
      { className: "prose-post" },
      createElement(
        ReactMarkdown,
        {
          remarkPlugins: [remarkGfm, remarkLinks],
          allowedElements: POST_ELEMENTS,
          unwrapDisallowed: true,
          components: { a },
        },
        text,
      ),
    ),
  );
}

const normalize = (html: string) => html.replace(/>\n+</g, "><").replace(/>\n+/g, ">").replace(/\n+</g, "<");
const render = (text: string) => normalize(renderToStaticMarkup(createElement(PostBody, { text })));

// Post text as people write it, and the edge cases of the subset.
const CORPUS = [
  "Just a sentence.",
  "Two\nlines in one paragraph.",
  "First paragraph.\n\nSecond paragraph.",
  "Hard break  \nnext line",
  "Backslash break\\\nnext line",
  "*em* and _em_ and **strong** and __strong__",
  "***both*** and *__mixed__*",
  "snake_case_names stay plain, and so does 2*3*4",
  "a * b * c with spaces",
  "**unclosed strong",
  "*a **b** c*",
  "~~gone~~ and ~also~ and ~~~not~~~",
  "Use `useEffect` here, or ``a `tick` inside``.",
  "` spaced code `",
  "```ts\nconst a = 1;\nconsole.log(a);\n```",
  "```\nno language\n```",
  "~~~rust\nfn main() {}\n~~~",
  "```js\nunclosed fence",
  "    indented code\n    second line",
  "- one\n- two\n- three",
  "* star\n* list",
  "1. first\n2. second",
  "3. starts at three\n4. four",
  "- loose\n\n- list",
  "- item\n  continued\n- next",
  "- outer\n  - inner\n  - inner two\n- outer two",
  "1) paren list\n2) two",
  "Paragraph\n- list right after",
  "Paragraph\n2. not a list",
  "> quoted text\n> more",
  "> quote\nlazy continuation",
  "> - list in quote\n> - two",
  "# Heading text",
  "## Second *level*",
  "Setext heading\n===",
  "Setext two\n---",
  "---",
  "Before\n\n***\n\nAfter",
  "[a link](https://example.com)",
  "[titled](https://example.com 'Title')",
  "[angle](<https://example.com/a b>)",
  "[bad](javascript:alert(1))",
  "[rel](/explore)",
  "<https://example.com/auto>",
  "<me@example.com>",
  "See https://example.com/path?q=1.",
  "See www.example.com, then (https://en.wikipedia.org/wiki/Foo_(bar)).",
  "https://github.com/tokio-rs/mini-redis/blob/master/src/lib.rs#L10-L20",
  "[the server](https://github.com/tokio-rs/mini-redis/blob/master/src/server.rs)",
  "https://example.com/a_b_c_d stays one link",
  "mail me at ana@example.com please",
  "hi @ana and @bo-b, not email@x.com",
  "#rust and #web-dev tags",
  "**@ana** wrote *#rust*",
  "`@ana` and `#rust` in code stay plain",
  "[@ana](https://example.com)",
  "Escapes: \\*not em\\* and \\# and \\[x\\]",
  "<b>html</b> stays text",
  "![image](https://example.com/a.png)",
  "Trailing spaces   ",
  "Tabs\tinside\ttext",
  "Emoji 🚀 and ünïcödé *ok*",
  "Line one\n\n\n\nafter many blanks",
  "*",
  "",
  "**bold with `code` inside** and *em [link](https://x.dev) em*",
  "[**strong link**](https://x.dev) and [`code link`](https://x.dev)",
  "*emphasis\nacross lines*",
  "__init__ and __main__ are dunder",
  "foo*bar*baz and foo_bar_baz",
  "*foo**bar**baz*",
  "**foo*bar*baz**",
  "*(**foo**)*",
  "_foo_bar_",
  "**a\n\nb**",
  "1. one\n\n   with paragraph\n2. two",
  "- item\n\n  ```js\n  code();\n  ```\n- next",
  "- a\n- b\n\nAfter the list.",
  "> quote\n\n> second quote",
  "> ```\n> code in quote\n> ```",
  ">no space quote",
  "Text with trailing backslash\\",
  "Price is $5 * 3 = $15",
  "https://github.com/a/b/pull/12) trailing paren",
  "Visit www.github.com/tokio-rs.",
  "http://localhost:3000 is not a domain",
  "See [docs][ref] later",
  "Numbers 1. not a list mid-line",
  "10. ten\n11. eleven",
  "- [link](https://x.dev)\n- **bold item**",
  "@ana's idea, (@bo), @-nope, me@ana",
  "#1 is not a tag, but #tokio is",
  "Use ~/.config and ~ alone",
  "a ~~b~~c~~d~~",
  "\\`not code\\`",
  "`unclosed code",
  "````\n```\nnested fence\n```\n````",
  "  - indented list",
  "Paragraph\n    indented continuation",
  "- one\n * two different bullet",
  "http://localhost:3000/path and https://x_y.com and www.a_b.c_d",
  "https://example.com/(paren) and https://example.com/a)b",
  "go to https://example.com/x?y=1&z=2!",
  "www.example",
  "https://",
];

describe("parsePostText matches the previous Markdown renderer", () => {
  for (const text of CORPUS) {
    test(JSON.stringify(text).slice(0, 60), () => {
      expect(render(text)).toBe(normalize(reference(text)));
    });
  }
});

describe("where post text differs from GitHub on purpose", () => {
  test("tables and task-list boxes stay as typed", () => {
    expect(render("| a | b |\n| - | - |")).toBe('<div class="prose-post"><p>| a | b |\n| - | - |</p></div>');
    expect(render("- [ ] task\n- [x] done")).toBe(
      '<div class="prose-post"><ul><li>[ ] task</li><li>[x] done</li></ul></div>',
    );
  });
});

describe("post text safety", () => {
  test("drops unsafe link schemes", () => {
    expect(safeUrl("javascript:alert(1)")).toBe("");
    expect(safeUrl("data:text/html,x")).toBe("");
    expect(safeUrl("https://example.com")).toBe("https://example.com");
    expect(safeUrl("/u/ana")).toBe("/u/ana");
    expect(render("[x](javascript:alert(1))")).not.toContain("javascript");
  });

  test("never emits raw HTML", () => {
    expect(render("<script>alert(1)</script>")).not.toContain("<script>");
    expect(render("<img src=x onerror=alert(1)>")).not.toContain("<img");
  });

  test("renders very long text as plain text without formatting", () => {
    const long = "*a* ".repeat(6000);
    const blocks = parsePostText(long);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({ t: "p" });
  });
});
