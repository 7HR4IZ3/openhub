import { highlightSnippet } from "@/lib/highlight";
import { parseHighlightBatch } from "@/lib/source";

/**
 * Colours code excerpts for the browser (`POST { items: [{ code, lang }] }`
 * → `{ html: [...] }`), so pages never download or run the highlighter.
 * Only this site's own pages may ask.
 */
export async function POST(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  if (site !== null && site !== "same-origin") return Response.json({ error: "Not allowed." }, { status: 403 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Bad request." }, { status: 400 });
  }
  const items = parseHighlightBatch(body);
  if (items === null) return Response.json({ error: "Bad request." }, { status: 400 });
  const html = await Promise.all(items.map((i) => highlightSnippet(i.code, i.lang)));
  return Response.json({ html }, { headers: { "Cache-Control": "no-store" } });
}
