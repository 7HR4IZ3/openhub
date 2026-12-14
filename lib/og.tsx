import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import type { PostView } from "@/convex/model";
import {
  CODE_IMAGE_LINE_HEIGHT,
  CODE_IMAGE_WIDTH,
  codeImageHeight,
  codeImageRows,
  type CodeSpan,
} from "@/lib/code-image";
import { SITE_TAGLINE } from "@/lib/site";
import { ORIGINAL_LABEL, parsePatch, segmentsOf, shortSha } from "@/lib/source";

/*
 * Share cards (Open Graph images) in the house style: warm paper, the
 * writing in Newsreader, names in Geist, code in Geist Mono. Every card is
 * built from data read as a signed-out visitor; anything not public gets
 * the plain OpenHub card instead.
 */

export const OG_SIZE = { width: 1200, height: 630 };
export const OG_TYPE = "image/png";

const C = {
  bg: "#faf9f6",
  surface: "#ffffff",
  sunken: "#f3f1ec",
  ink: "#1f1e1c",
  ink2: "#57534e",
  ink3: "#716c64",
  line: "#e8e5df",
  accent: "#1f4fd1",
  added: "#e3f4e8",
  removed: "#fbe9e7",
  addedInk: "#2f855a",
  removedInk: "#b42318",
  amber: "#f2c14e",
  amberDeep: "#c98a12",
  highlight: "#fbe7b0",
};

type Font = { name: string; data: Buffer; weight: 400 | 500 | 600; style: "normal" };

let fonts: Promise<Font[]> | null = null;

/** The three faces, read once per server instance. */
function loadFonts(): Promise<Font[]> {
  fonts ??= (async () => {
    const dir = join(process.cwd(), "assets/fonts");
    const [serif, sans, sansBold, mono] = await Promise.all([
      readFile(join(dir, "newsreader-latin-500-normal.woff")),
      readFile(join(dir, "geist-sans-latin-400-normal.woff")),
      readFile(join(dir, "geist-sans-latin-600-normal.woff")),
      readFile(join(dir, "geist-mono-latin-400-normal.woff")),
    ]);
    return [
      { name: "Newsreader", data: serif, weight: 500, style: "normal" },
      { name: "Geist", data: sans, weight: 400, style: "normal" },
      { name: "Geist", data: sansBold, weight: 600, style: "normal" },
      { name: "Geist Mono", data: mono, weight: 400, style: "normal" },
    ];
  })();
  return fonts;
}

export async function renderCard(node: React.ReactElement): Promise<ImageResponse> {
  return new ImageResponse(node, { ...OG_SIZE, fonts: await loadFonts() });
}

/** Plain text for a card: markdown marks dropped, whitespace folded, cut at `max`. */
export function cardText(text: string, max: number): string {
  const plain = text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*_`>#~]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return plain.length > max ? `${plain.slice(0, max - 1).trimEnd()}…` : plain;
}

/** The mark from app/icon.svg: a highlighted line with a speech tail, between two quiet ones. */
function Mark({ size }: { size: number }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size}>
      <rect width="64" height="64" rx="15" fill={C.ink} />
      <rect x="12" y="13" width="26" height="6" rx="3" fill={C.bg} fillOpacity=".5" />
      <path d="M10 24.5h37a7.5 7.5 0 0 1 0 15H31l-8.5 8.5v-8.5H10z" fill={C.amber} />
      <path d="M10 24.5h4.5v15H10z" fill={C.amberDeep} />
      <rect x="19" y="29" width="25" height="6" rx="3" fill={C.ink} />
      <rect x="12" y="51" width="16" height="6" rx="3" fill={C.bg} fillOpacity=".5" />
    </svg>
  );
}

function Frame({ children, footer }: { children: React.ReactNode; footer?: string }) {
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        background: C.bg,
        padding: "56px 64px",
        fontFamily: "Geist",
        color: C.ink,
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }}>{children}</div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 28 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <Mark size={36} />
          <div style={{ fontFamily: "Newsreader", fontSize: 30 }}>OpenHub</div>
        </div>
        {footer && <div style={{ fontSize: 22, color: C.ink3 }}>{footer}</div>}
      </div>
    </div>
  );
}

function Person({ name, login, size = 64 }: { name: string | null; login: string; size?: number }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          width: size,
          height: size,
          borderRadius: size,
          background: C.sunken,
          border: `1px solid ${C.line}`,
          color: C.ink2,
          fontSize: size * 0.42,
          fontWeight: 600,
        }}
      >
        {(name ?? login).slice(0, 1).toUpperCase()}
      </div>
      <div style={{ display: "flex", flexDirection: "column" }}>
        {name && <div style={{ fontSize: 30, fontWeight: 600 }}>{name}</div>}
        <div style={{ fontSize: name ? 24 : 30, color: name ? C.ink3 : C.ink, fontWeight: name ? 400 : 600 }}>
          {`@${login}`}
        </div>
      </div>
    </div>
  );
}

/** A code panel: the file in its header, then the first lines. */
function Code({ title, lines }: { title: string; lines: { text: string; tint?: "add" | "del" | "hunk" }[] }) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        marginTop: 26,
        border: `1px solid ${C.line}`,
        borderRadius: 18,
        background: C.surface,
        overflow: "hidden",
        flex: 1,
        minHeight: 0,
      }}
    >
      <div
        style={{
          display: "flex",
          flexShrink: 0,
          padding: "12px 22px",
          borderBottom: `1px solid ${C.line}`,
          fontSize: 20,
          color: C.ink2,
        }}
      >
        {title}
      </div>
      <div
        style={{ display: "flex", flexDirection: "column", padding: "10px 0", fontFamily: "Geist Mono", fontSize: 21 }}
      >
        {lines.map((l, i) => (
          <div
            key={i}
            style={{
              display: "flex",
              padding: "2px 22px",
              whiteSpace: "pre",
              overflow: "hidden",
              background: l.tint === "add" ? C.added : l.tint === "del" ? C.removed : "transparent",
              color: l.tint === "hunk" ? C.ink3 : C.ink,
            }}
          >
            {l.text || " "}
          </div>
        ))}
      </div>
    </div>
  );
}

const MAX_CODE_LINES = 7;
const MAX_LINE_CHARS = 78;

function clip(line: string): string {
  const expanded = line.replace(/\t/g, "  ");
  return expanded.length > MAX_LINE_CHARS ? `${expanded.slice(0, MAX_LINE_CHARS - 1)}…` : expanded;
}

/** A post's card, or null when it isn't something everyone can see. */
export function PostCardImage({ post }: { post: PostView }) {
  const author = post.author!;
  const source = post.sources[0];
  const hasCode = !!source || !!post.diff || !!post.original;
  const body = cardText(post.body, hasCode ? 160 : 300);
  let code: React.ReactNode = null;
  if (source) {
    // Several ranges: the first, which is what the card's eye lands on.
    const first = segmentsOf(source)[0]!;
    const lines = first.code.split("\n").slice(0, MAX_CODE_LINES);
    code = (
      <Code
        title={`${source.owner}/${source.repo} · ${source.path.split("/").pop()}:${first.start}-${first.end}`}
        lines={lines.map((text) => ({ text: clip(text) }))}
      />
    );
  } else if (post.original) {
    const o = post.original;
    code = (
      <Code
        title={`${o.title ?? "Untitled"} · ${ORIGINAL_LABEL}`}
        lines={o.code
          .split("\n")
          .slice(0, MAX_CODE_LINES)
          .map((text) => ({ text: clip(text) }))}
      />
    );
  } else if (post.diff) {
    const d = post.diff;
    const rows = parsePatch(d.patch).slice(0, MAX_CODE_LINES);
    code = (
      <Code
        title={`${d.owner}/${d.repo} · ${d.path.split("/").pop()}  +${d.additions} −${d.deletions}`}
        lines={rows.map((r) =>
          r.kind === "hunk"
            ? { text: clip(r.text), tint: "hunk" as const }
            : {
                text: clip(`${r.kind === "add" ? "+" : r.kind === "del" ? "−" : " "} ${r.text}`),
                tint: r.kind === "add" ? ("add" as const) : r.kind === "del" ? ("del" as const) : undefined,
              },
        )}
      />
    );
  }
  return (
    <Frame
      footer={
        source ? `${source.owner}/${source.repo}` : post.diff ? `${post.diff.owner}/${post.diff.repo}` : undefined
      }
    >
      <Person name={author.name} login={author.login} />
      <div
        style={{
          display: "flex",
          marginTop: 26,
          fontFamily: "Newsreader",
          fontSize: hasCode ? 38 : 50,
          lineHeight: 1.3,
          color: C.ink,
        }}
      >
        {body}
      </div>
      {code}
    </Frame>
  );
}

export function ProfileCardImage({
  name,
  login,
  bio,
  followers,
  following,
}: {
  name: string | null;
  login: string;
  bio: string | null;
  followers: number;
  following: number;
}) {
  return (
    <Frame>
      <Person name={name} login={login} size={96} />
      {bio && (
        <div style={{ display: "flex", marginTop: 34, fontFamily: "Newsreader", fontSize: 42, lineHeight: 1.3 }}>
          {cardText(bio, 200)}
        </div>
      )}
      <div style={{ display: "flex", gap: 36, marginTop: "auto", fontSize: 26, color: C.ink2 }}>
        <div style={{ display: "flex", gap: 8 }}>
          <span style={{ color: C.ink, fontWeight: 600 }}>{followers.toLocaleString("en")}</span> followers
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <span style={{ color: C.ink, fontWeight: 600 }}>{following.toLocaleString("en")}</span> following
        </div>
      </div>
    </Frame>
  );
}

export function CollectionCardImage({
  title,
  description,
  login,
  items,
}: {
  title: string;
  description: string | null;
  login: string;
  items: number;
}) {
  return (
    <Frame footer={`${items} ${items === 1 ? "item" : "items"}`}>
      <div style={{ display: "flex", fontSize: 24, color: C.ink3 }}>{`A collection by @${login}`}</div>
      <div style={{ display: "flex", marginTop: 18, fontFamily: "Newsreader", fontSize: 64, lineHeight: 1.15 }}>
        {cardText(title, 90)}
      </div>
      {description && (
        <div style={{ display: "flex", marginTop: 24, fontSize: 30, lineHeight: 1.4, color: C.ink2 }}>
          {cardText(description, 220)}
        </div>
      )}
    </Frame>
  );
}

/** For anything missing or not public. */
export function PlainCardImage() {
  return (
    <Frame>
      <div style={{ display: "flex", flex: 1, flexDirection: "column", justifyContent: "center" }}>
        <div style={{ display: "flex", fontFamily: "Newsreader", fontSize: 64, lineHeight: 1.15, maxWidth: 900 }}>
          {SITE_TAGLINE}
        </div>
      </div>
    </Frame>
  );
}

/**
 * The site's own card, for the landing page and every page without one of
 * its own: the headline, and tempo's parse.ts with lines 14–18 selected and
 * a reply under it. tempo, Ana Lima and Kenji Sato are fictional.
 */
export function SiteCardImage({
  lines,
  first,
  selected,
}: {
  /** Highlighted lines, the first numbered `first`. */
  lines: CodeSpan[][];
  first: number;
  selected: [number, number];
}) {
  const shadow = "0 18px 40px rgba(31, 30, 28, 0.10), 0 2px 6px rgba(31, 30, 28, 0.06)";
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        position: "relative",
        overflow: "hidden",
        background: C.bg,
        fontFamily: "Geist",
        color: C.ink,
      }}
    >
      <div
        style={{
          position: "absolute",
          left: 72,
          top: 64,
          width: 540,
          display: "flex",
          flexDirection: "column",
        }}
      >
        {/* At the top: X lays the page title over the card's bottom left corner. */}
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <Mark size={48} />
          <div style={{ fontFamily: "Newsreader", fontSize: 38 }}>OpenHub</div>
        </div>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            marginTop: 56,
            fontFamily: "Newsreader",
            fontSize: 80,
            lineHeight: 1.02,
            letterSpacing: -2,
          }}
        >
          <span>Somebody</span>
          <span>should</span>
          <span>read the code.</span>
        </div>
        <div style={{ display: "flex", marginTop: 28, fontSize: 26, lineHeight: 1.4, color: C.ink2 }}>
          Select the lines that matter and talk about them with the people who wrote them.
        </div>
      </div>
      <div
        style={{
          position: "absolute",
          left: 640,
          top: 64,
          width: 700,
          display: "flex",
          flexDirection: "column",
          border: `1px solid ${C.line}`,
          borderRadius: 20,
          background: C.surface,
          boxShadow: shadow,
          overflow: "hidden",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: "14px 24px",
            borderBottom: `1px solid ${C.line}`,
            fontSize: 19,
            color: C.ink3,
          }}
        >
          <span>ana/tempo</span>
          <span>/</span>
          <span style={{ fontFamily: "Geist Mono", fontSize: 18, color: C.ink }}>src/parse.ts</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", padding: "12px 0", fontFamily: "Geist Mono" }}>
          {lines.map((spans, i) => {
            const n = first + i;
            const on = n >= selected[0] && n <= selected[1];
            return (
              <div
                key={n}
                style={{
                  display: "flex",
                  height: 32,
                  alignItems: "center",
                  fontSize: 18,
                  background: on ? C.highlight : "transparent",
                  borderLeft: `4px solid ${on ? C.amberDeep : "transparent"}`,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "flex-end",
                    width: 52,
                    paddingRight: 18,
                    flexShrink: 0,
                    color: on ? C.amberDeep : C.ink3,
                  }}
                >
                  {String(n)}
                </div>
                <span style={{ display: "flex", whiteSpace: "pre" }}>
                  {spans.length === 0
                    ? " "
                    : spans.map((s, j) => (
                        <span key={j} style={{ color: s.color ?? C.ink }}>
                          {s.text}
                        </span>
                      ))}
                </span>
              </div>
            );
          })}
        </div>
      </div>
      <div
        style={{
          position: "absolute",
          left: 700,
          bottom: 52,
          width: 430,
          display: "flex",
          flexDirection: "column",
          gap: 10,
          padding: "18px 24px 20px",
          border: `1px solid ${C.line}`,
          borderRadius: 18,
          background: C.surface,
          boxShadow: shadow,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12, fontSize: 20 }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: 36,
              height: 36,
              borderRadius: 36,
              background: "#dde7fb",
              color: C.accent,
              fontSize: 17,
              fontWeight: 600,
            }}
          >
            K
          </div>
          <span style={{ fontWeight: 600 }}>Kenji Sato</span>
          <span style={{ color: C.ink3 }}>@kenji · on L14–18</span>
        </div>
        <div style={{ display: "flex", fontFamily: "Newsreader", fontSize: 28, lineHeight: 1.3 }}>
          Why 64 and not 100?
        </div>
      </div>
    </div>
  );
}

/**
 * "Copy as image" (F31): a snippet on the paper ground, its file and lines
 * above, highlighted code with line numbers, and the commit and the mark
 * below. The height follows the lines.
 */
export async function renderCodeImage(snippet: {
  owner: string;
  repo: string;
  path: string;
  commitSha: string;
  startLine: number;
  endLine: number;
  lines: CodeSpan[][];
  /** Each row's line number, null for the gap between ranges; counts on from startLine when absent. */
  numbers?: (number | null)[];
  /** The lines in the footer, for an excerpt of several ranges. */
  label?: string;
}): Promise<ImageResponse> {
  const { rows, more } = codeImageRows(snippet.lines);
  const numberOf = (i: number) => (snippet.numbers ? snippet.numbers[i] : snippet.startLine + i);
  const last = snippet.endLine;
  // Satori has no `ch` unit: Geist Mono at 22px is about 13.2px a character.
  const gutter = 28 + Math.ceil(String(last).length * 13.5) + 18;
  const height = codeImageHeight(rows.length, more > 0);
  const node = (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        background: C.bg,
        padding: 48,
        fontFamily: "Geist",
        color: C.ink,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", height: 40, fontSize: 22, color: C.ink2, gap: 10 }}>
        <span style={{ color: C.ink3 }}>{`${snippet.owner}/${snippet.repo}`}</span>
        <span style={{ color: C.ink3 }}>·</span>
        <span style={{ fontFamily: "Geist Mono", fontSize: 20, color: C.ink }}>{snippet.path}</span>
      </div>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          padding: "22px 0",
          border: `1px solid ${C.line}`,
          borderRadius: 18,
          background: C.surface,
          fontFamily: "Geist Mono",
          fontSize: 22,
        }}
      >
        {rows.map((spans, i) => (
          <div
            key={i}
            style={{ display: "flex", height: CODE_IMAGE_LINE_HEIGHT, alignItems: "center", paddingRight: 28 }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "flex-end",
                width: gutter,
                paddingRight: 18,
                color: C.ink3,
                flexShrink: 0,
              }}
            >
              {numberOf(i) === null ? "⋯" : String(numberOf(i))}
            </div>
            <span style={{ display: "flex", whiteSpace: "pre" }}>
              {spans.length === 0
                ? " "
                : spans.map((s, j) => (
                    <span key={j} style={{ color: s.color ?? C.ink }}>
                      {s.text}
                    </span>
                  ))}
            </span>
          </div>
        ))}
        {more > 0 && (
          <div
            style={{
              display: "flex",
              height: CODE_IMAGE_LINE_HEIGHT,
              alignItems: "center",
              paddingLeft: gutter,
              color: C.ink3,
              fontFamily: "Geist",
              fontSize: 20,
            }}
          >
            {`+${more} more ${more === 1 ? "line" : "lines"}`}
          </div>
        )}
      </div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: "auto" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <Mark size={30} />
          <div style={{ fontFamily: "Newsreader", fontSize: 26 }}>OpenHub</div>
        </div>
        <div style={{ display: "flex", fontFamily: "Geist Mono", fontSize: 18, color: C.ink3 }}>
          {`${snippet.label ?? `L${snippet.startLine}${snippet.endLine !== snippet.startLine ? `–${snippet.endLine}` : ""}`} @ ${shortSha(snippet.commitSha)}`}
        </div>
      </div>
    </div>
  );
  return new ImageResponse(node, { width: CODE_IMAGE_WIDTH, height, fonts: await loadFonts() });
}
