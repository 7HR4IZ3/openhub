/**
 * The "Discuss on OpenHub" README badge (F55, 8.3): a flat SVG in the
 * shields.io shape, drawn without fonts it can't rely on. Pure, so it is
 * tested and the same wherever it runs.
 */

const HEIGHT = 20;
const PAD = 6;
const ICON = 14;
const INK = "#1f1e1c";
const AMBER = "#f2c14e";
const GREY = "#8a8780";

/** Roughly how wide `text` is at 11px in Verdana-like fonts; `textLength` makes it exact. */
export function textWidth(text: string): number {
  let width = 0;
  for (const ch of text) {
    if (" .,:;|!'ijlIt()[]f".includes(ch)) width += 3.9;
    else if ("r1".includes(ch)) width += 4.7;
    else if ("mwMW".includes(ch)) width += 9.9;
    else if (/[A-Z]/.test(ch)) width += 7.5;
    else if (/[0-9+]/.test(ch)) width += 7;
    else width += 6.6;
  }
  return Math.round(width * 10) / 10;
}

export type BadgeState = { kind: "posts"; posts: number } | { kind: "not_found" };

/** The right half's words: "discuss" before anyone posted, else the count (100 means 100 or more). */
export function badgeMessage(state: BadgeState, cap = 100): string {
  if (state.kind === "not_found") return "not found";
  if (state.posts <= 0) return "discuss";
  if (state.posts >= cap) return `${cap}+ posts`;
  return `${state.posts} ${state.posts === 1 ? "post" : "posts"}`;
}

function escapeXml(s: string): string {
  return s.replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c]!);
}

/** The badge: the mark and "OpenHub" on ink, the message on amber (grey when not found). */
export function badgeSvg(state: BadgeState): string {
  const label = "OpenHub";
  const message = badgeMessage(state);
  const labelText = textWidth(label);
  const messageText = textWidth(message);
  const left = PAD + ICON + 4 + labelText + PAD;
  const right = PAD + messageText + PAD;
  const width = left + right;
  const found = state.kind === "posts";
  const title = escapeXml(`${label}: ${message}`);
  const font = `font-family="Geist,Verdana,'DejaVu Sans',sans-serif" font-size="11"`;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${HEIGHT}" role="img" aria-label="${title}">`,
    `<title>${title}</title>`,
    `<clipPath id="r"><rect width="${width}" height="${HEIGHT}" rx="3"/></clipPath>`,
    `<g clip-path="url(#r)">`,
    `<rect width="${left}" height="${HEIGHT}" fill="${INK}"/>`,
    `<rect x="${left}" width="${right}" height="${HEIGHT}" fill="${found ? AMBER : GREY}"/>`,
    `</g>`,
    // The mark without its square: two paper lines and the amber bubble.
    `<g transform="translate(${PAD - 2} 3) scale(${ICON / 64})">`,
    `<rect x="12" y="13" width="26" height="6" rx="3" fill="#faf9f6" fill-opacity=".5"/>`,
    `<path d="M10 24.5h37a7.5 7.5 0 0 1 0 15H31l-8.5 8.5v-8.5H10z" fill="${AMBER}"/>`,
    `<rect x="19" y="29" width="25" height="6" rx="3" fill="${INK}"/>`,
    `<rect x="12" y="51" width="16" height="6" rx="3" fill="#faf9f6" fill-opacity=".5"/>`,
    `</g>`,
    `<g ${font} text-rendering="geometricPrecision">`,
    `<text x="${PAD + ICON + 4}" y="14" fill="#faf9f6" textLength="${labelText}">${label}</text>`,
    `<text x="${left + PAD}" y="14" fill="${found ? INK : "#ffffff"}" textLength="${messageText}">${escapeXml(message)}</text>`,
    `</g>`,
    `</svg>`,
  ].join("");
}

/** The Markdown to paste into a README: the badge, linking to the repository's discussion here. */
export function badgeMarkdown(origin: string, owner: string, repo: string): string {
  const path = `${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  return `[![Discuss on OpenHub](${origin}/badge/${path})](${origin}/repos/${path})`;
}
