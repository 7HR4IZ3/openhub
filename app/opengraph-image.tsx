import { TEMPO_PARSE } from "@/components/landing/tempo";
import { highlightSpans } from "@/lib/highlight";
import { OG_SIZE, OG_TYPE, renderCard, SiteCardImage } from "@/lib/og";

export const alt =
  "OpenHub: somebody should read the code. A file from a repository with five lines selected, and a reply asking about them.";
export const size = OG_SIZE;
export const contentType = OG_TYPE;

/** Lines 13–23 of tempo's parse.ts, with 14–18 (the length check) selected, as on the landing page. */
const FIRST = 13;
const LAST = 23;

export default async function Image() {
  // The whole file, so the lines inside the doc comment are coloured as comment.
  const lines = (await highlightSpans(TEMPO_PARSE, "typescript")).slice(FIRST - 1, LAST);
  return renderCard(<SiteCardImage lines={lines} first={FIRST} selected={[14, 18]} />);
}
