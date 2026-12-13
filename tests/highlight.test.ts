import { describe, expect, test, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { POST } from "@/app/api/highlight/route";
import { highlightSnippet } from "@/lib/highlight";
import { HIGHLIGHT_BATCH, HIGHLIGHT_MAX_CHARS, parseHighlightBatch } from "@/lib/source";

function request(body: unknown, site: string | null = "same-origin") {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (site !== null) headers["sec-fetch-site"] = site;
  return new Request("http://localhost/api/highlight", { method: "POST", headers, body: JSON.stringify(body) });
}

describe("parseHighlightBatch", () => {
  test("accepts a batch of snippets", () => {
    expect(parseHighlightBatch({ items: [{ code: "let a = 1;", lang: "rust" }] })).toEqual([
      { code: "let a = 1;", lang: "rust" },
    ]);
  });

  test("rejects malformed, empty and oversized batches", () => {
    expect(parseHighlightBatch(null)).toBeNull();
    expect(parseHighlightBatch({ items: [] })).toBeNull();
    expect(parseHighlightBatch({ items: [{ code: 1, lang: "rust" }] })).toBeNull();
    expect(parseHighlightBatch({ items: [{ code: "x", lang: "<script>" }] })).toBeNull();
    const many = Array.from({ length: HIGHLIGHT_BATCH + 1 }, () => ({ code: "x", lang: "rust" }));
    expect(parseHighlightBatch({ items: many })).toBeNull();
    expect(parseHighlightBatch({ items: [{ code: "x".repeat(HIGHLIGHT_MAX_CHARS + 1), lang: "rust" }] })).toBeNull();
  });
});

describe("highlightSnippet", () => {
  test("colours known languages with both themes, one line per span", async () => {
    const html = await highlightSnippet("fn main() {}\nlet x = 1;", "rust");
    expect(html).toContain('class="shiki');
    expect(html.match(/class="line"/g)).toHaveLength(2);
    expect(html).toContain("--shiki-dark");
  });

  test("renders unknown languages as plain text and escapes it", async () => {
    const html = await highlightSnippet("<b>hi</b>", "not-a-language");
    expect(html).toContain("&#x3C;b>hi&#x3C;/b>");
    expect(html).not.toContain("<b>");
  });
});

describe("POST /api/highlight", () => {
  test("returns one coloured excerpt per item, in order", async () => {
    const res = await POST(
      request({
        items: [
          { code: "fn a() {}", lang: "rust" },
          { code: "const b = 2", lang: "typescript" },
        ],
      }),
    );
    expect(res.status).toBe(200);
    const { html } = (await res.json()) as { html: string[] };
    expect(html).toHaveLength(2);
    expect(html[0]).toContain("fn");
    expect(html[1]).toContain("const");
  });

  test("refuses other sites and bad bodies", async () => {
    expect((await POST(request({ items: [{ code: "x", lang: "rust" }] }, "cross-site"))).status).toBe(403);
    expect((await POST(request({ items: [] }))).status).toBe(400);
    const bad = new Request("http://localhost/api/highlight", { method: "POST", body: "{" });
    expect((await POST(bad)).status).toBe(400);
  });
});
