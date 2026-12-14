import type { Element, ElementContent, Root } from "hast";
import { defaultSchema, sanitize } from "hast-util-sanitize";
import { toHtml } from "hast-util-to-html";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";
import type { PostView } from "@/convex/model";
import type { PostSource } from "@/convex/schema";
import { withGaps } from "@/lib/code-image";
import { POST_ELEMENTS, remarkLinks, shortLabel } from "@/lib/post-markdown";
import { cardText, SITE_NAME } from "@/lib/site";
import {
  ORIGINAL_LABEL,
  diffLines,
  formatLineHashes,
  formatLineLabel,
  formatRangesLabel,
  githubBlobUrl,
  parsePatch,
  rangesOf,
  readerBlobUrl,
  readerUrlForGitHub,
  shortSha,
} from "@/lib/source";

export { embedCode } from "@/lib/embed-code";

/*
 * Embeds (F32): a post as a standalone HTML page that other sites may
 * frame. No app shell, no Convex client and no fonts to load: plain HTML,
 * inline CSS in the house tokens, and a few lines of script that tell the
 * parent page its height. Everything comes from a post read as a signed-out
 * visitor; the route refuses anything that isn't public.
 */

/** Message type the embed posts to its parent with its height. */
export const EMBED_HEIGHT_MESSAGE = "openhub:embed-height";

/** The response headers every embed answer carries: framable anywhere, nothing else allowed in. */
export const EMBED_HEADERS: Record<string, string> = {
  "Content-Type": "text/html; charset=utf-8",
  "Content-Security-Policy":
    "default-src 'none'; img-src https: data:; media-src https:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors *",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Robots-Tag": "noindex",
};

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

const SCHEMA = {
  ...defaultSchema,
  tagNames: POST_ELEMENTS,
  attributes: { a: ["href", "target", "rel"] },
  protocols: { href: ["http", "https"] },
  clobberPrefix: "",
  ancestors: {},
};

/** Replaces elements posts can't use with their children (as react-markdown's `unwrapDisallowed`). */
function unwrap(children: ElementContent[]): ElementContent[] {
  return children.flatMap((child) => {
    if (child.type !== "element") return [child];
    child.children = unwrap(child.children);
    return POST_ELEMENTS.includes(child.tagName) ? [child] : child.children;
  });
}

/** Points every link out of the frame: OpenHub's own pages absolute, GitHub code to the reader. */
function retarget(node: Root | Element, origin: string) {
  for (const child of node.children) {
    if (child.type !== "element") continue;
    if (child.tagName === "a") {
      const href = String(child.properties.href ?? "");
      const reader = href.startsWith("https://") ? readerUrlForGitHub(href) : null;
      if (href.startsWith("/")) child.properties.href = origin + href;
      else if (reader) {
        child.properties.href = origin + reader;
        const only = child.children.length === 1 ? child.children[0] : null;
        if (only?.type === "text" && only.value === href) {
          child.children = [
            {
              type: "element",
              tagName: "code",
              properties: {},
              children: [{ type: "text", value: shortLabel(reader) }],
            },
          ];
        }
      }
      child.properties.target = "_blank";
      child.properties.rel = ["noopener", "noreferrer", "nofollow", "ugc"];
    }
    retarget(child, origin);
  }
}

/** Post text as safe HTML: the same Markdown subset, mentions and hashtags as the app. */
export function embedBodyHtml(text: string, origin: string): string {
  const processor = unified().use(remarkParse).use(remarkGfm).use(remarkLinks).use(remarkRehype);
  const tree = processor.runSync(processor.parse(text)) as Root;
  tree.children = unwrap(tree.children as ElementContent[]);
  retarget(tree, origin);
  return toHtml(sanitize(tree, SCHEMA));
}

const DATE = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

const LOGO =
  '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><rect x="1" y="1" width="22" height="22" rx="6" fill="currentColor"/><path d="M9.5 8 6 12l3.5 4M14.5 8 18 12l-3.5 4" fill="none" stroke="var(--bg)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const HEART =
  '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"><path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.3a4.3 4.3 0 0 1 7.5 2.5C19.5 15.4 12 20 12 20z"/></svg>';
const REPLY =
  '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"><path d="M4.5 11.5c0-4 3.4-7 7.5-7s7.5 3 7.5 7-3.4 7-7.5 7c-1.2 0-2.4-.3-3.4-.7L4.5 19l1-3.6c-.6-1.1-1-2.5-1-3.9z"/></svg>';

function codeRows(rows: { kind: "add" | "del" | "same" | "hunk"; text: string; n: string }[]): string {
  return rows
    .map(
      (r) =>
        `<div class="row ${r.kind}"><span class="n">${escapeHtml(r.n)}</span><span class="sign">${
          r.kind === "add" ? "+" : r.kind === "del" ? "−" : ""
        }</span><span class="t">${escapeHtml(r.text) || " "}</span></div>`,
    )
    .join("");
}

/**
 * A post as a complete HTML document. `codeHtml` is the first excerpt
 * highlighted by the server (Shiki), or null for plain text.
 */
export function embedPostHtml(
  post: PostView,
  { origin, codeHtml, theme }: { origin: string; codeHtml: string | null; theme: "light" | "dark" | null },
): string {
  const author = post.author!;
  const postUrl = `${origin}/posts/${post._id}`;
  const profile = `${origin}/u/${encodeURIComponent(author.login)}`;
  const parts: string[] = [];

  const avatar = author.avatarUrl
    ? `<img class="avatar" src="${escapeHtml(author.avatarUrl)}" alt="" width="36" height="36">`
    : `<span class="avatar initial">${escapeHtml((author.name ?? author.login).slice(0, 1).toUpperCase())}</span>`;
  parts.push(
    `<header><a class="who" href="${profile}">${avatar}<span class="names"><span class="name">${escapeHtml(
      author.name ?? author.login,
    )}</span><span class="login">@${escapeHtml(author.login)} · ${DATE.format(post.createdAt)}</span></span></a>` +
      `<a class="mark" href="${postUrl}" aria-label="Open on OpenHub" title="Open on OpenHub">${LOGO}</a></header>`,
  );
  if (post.isReply && post.replyToLogin) {
    parts.push(
      `<p class="context">Replying to <a href="${origin}/u/${encodeURIComponent(post.replyToLogin)}">@${escapeHtml(post.replyToLogin)}</a></p>`,
    );
  }
  if (post.body.trim()) parts.push(`<div class="body">${embedBodyHtml(post.body, origin)}</div>`);

  const source = post.sources[0];
  if (source) {
    const range = { start: source.startLine, end: source.endLine };
    const ranges = rangesOf(source);
    const reader = `${origin}${readerBlobUrl(source.owner, source.repo, source.commitSha, source.path)}#${formatLineHashes(ranges)}`;
    let inner: string;
    if (source.proposed !== undefined) {
      let n = source.startLine;
      inner = `<div class="rows">${codeRows(
        diffLines(source.code, source.proposed).map((l) => ({
          kind: l.kind,
          text: l.text,
          n: l.kind === "add" ? "" : String(n++),
        })),
      )}</div>`;
    } else if (ranges.length > 1) {
      // Several ranges: plain rows numbered per range, a gap row between them.
      const { lines, numbers } = withGaps(source.code.split("\n"), ranges, "⋯");
      inner = `<div class="rows">${codeRows(
        lines.map((text, i) => ({ kind: numbers[i] === null ? "hunk" : "same", text, n: String(numbers[i] ?? "") })),
      )}</div>`;
    } else if (codeHtml) {
      inner = `<div class="lines" style="counter-reset:line ${source.startLine - 1}">${codeHtml}</div>`;
    } else {
      inner = `<div class="rows">${codeRows(
        source.code.split("\n").map((text, i) => ({ kind: "same", text, n: String(source.startLine + i) })),
      )}</div>`;
    }
    const more = post.sources.length - 1;
    parts.push(
      `<figure class="code"><figcaption><a href="${reader}"><b>${escapeHtml(`${source.owner}/${source.repo}`)}</b> · ${escapeHtml(
        source.path,
      )}</a>${source.proposed !== undefined ? '<span class="pill">Suggested</span>' : ""}<a class="gh" href="${githubBlobUrl(
        source.owner,
        source.repo,
        source.commitSha,
        source.path,
        range,
      )}" aria-label="Open on GitHub" title="Open on GitHub">↗</a></figcaption>${inner}<div class="meta">${escapeHtml(
        formatRangesLabel(ranges),
      )} · ${escapeHtml(source.ref ?? "")} @ ${shortSha(source.commitSha)}${
        source.license ? ` · ${escapeHtml(source.license)}` : ""
      }${more > 0 ? ` · <a href="${postUrl}">+${more} ${more === 1 ? "file" : "files"}</a>` : ""}</div></figure>`,
    );
  } else if (post.original) {
    const o = post.original;
    parts.push(
      `<figure class="code"><figcaption><span><b>${escapeHtml(o.title ?? "Untitled")}</b></span><span class="pill">${ORIGINAL_LABEL}</span></figcaption><div class="rows">${codeRows(
        o.code.split("\n").map((text, i) => ({ kind: "same", text, n: String(i + 1) })),
      )}</div><div class="meta">${escapeHtml(o.language)}</div></figure>`,
    );
  } else if (post.diff) {
    const d = post.diff;
    const rows = parsePatch(d.patch).map((r) =>
      r.kind === "hunk"
        ? { kind: "hunk" as const, text: r.text, n: "" }
        : { kind: r.kind, text: r.text, n: String(r.kind === "del" ? r.oldLine : r.newLine) },
    );
    parts.push(
      `<figure class="code"><figcaption><a href="${origin}/repos/${d.owner}/${d.repo}"><b>${escapeHtml(
        `${d.owner}/${d.repo}`,
      )}</b> · ${escapeHtml(d.path)}</a><span class="add">+${d.additions}</span><span class="del">−${d.deletions}</span></figcaption><div class="rows">${codeRows(
        rows,
      )}</div><div class="meta">${d.baseSha ? `${shortSha(d.baseSha)}…` : "@ "}${shortSha(d.headSha)}</div></figure>`,
    );
  }

  const video = post.images[0]?.durationMs != null ? post.images[0] : null;
  if (video) {
    parts.push(
      `<div class="video"><video src="${escapeHtml(video.url)}" controls playsinline preload="metadata"></video></div>`,
    );
  } else if (post.images.length > 0) {
    parts.push(
      `<a class="images n${post.images.length}" href="${postUrl}">${post.images
        .map((i) => `<img src="${escapeHtml(i.url)}" alt="" loading="lazy">`)
        .join("")}</a>`,
    );
  }

  if (post.poll) {
    // An option's code is linked by file and lines; the post page shows it in full.
    const optionCode = (src: PostSource, at: string) => {
      const range = { start: src.startLine, end: src.endLine };
      return `<a class="ocode" href="${at}${readerBlobUrl(src.owner, src.repo, src.commitSha, src.path, range)}">${escapeHtml(
        `${src.owner}/${src.repo}`,
      )} · ${escapeHtml(src.path)} · ${escapeHtml(formatLineLabel(range))}</a>`;
    };
    const p = post.poll;
    const shown = p.options.every((o) => o.votes !== null);
    const lead = Math.max(...p.options.map((o) => o.votes ?? 0));
    parts.push(
      `<div class="poll">${p.options
        .map((o) => {
          const pct = shown && p.total > 0 ? Math.round(((o.votes ?? 0) / p.total) * 100) : null;
          return `<div class="opt${pct !== null && o.votes === lead && lead > 0 ? " lead" : ""}">${
            pct !== null ? `<span class="bar" style="width:${pct}%"></span>` : ""
          }<span class="label">${escapeHtml(o.text)}</span>${pct !== null ? `<span class="pct">${pct}%</span>` : ""}</div>${
            o.source ? optionCode(o.source, origin) : ""
          }`;
        })
        .join("")}<p class="small">${p.total} ${p.total === 1 ? "vote" : "votes"} · ${
        p.closed ? "Final results" : `<a href="${postUrl}">Vote on OpenHub</a>`
      }</p></div>`,
    );
  }

  if (post.quoted) {
    const q = post.quoted;
    parts.push(
      q.available
        ? `<a class="quoted" href="${origin}/posts/${q._id}"><span class="login"><b>${escapeHtml(
            q.author.name ?? q.author.login,
          )}</b> @${escapeHtml(q.author.login)}</span><span class="qbody">${escapeHtml(q.body.slice(0, 280))}</span></a>`
        : `<p class="unavailable">This post is unavailable.</p>`,
    );
  }

  const reactions = post.reactionTotal;
  parts.push(
    `<footer><a href="${postUrl}" title="Reactions">${HEART}${reactions > 0 ? `<span>${reactions}</span>` : ""}</a><a href="${postUrl}" title="Replies">${REPLY}${
      post.replyCount > 0 ? `<span>${post.replyCount}</span>` : ""
    }</a><a class="open" href="${postUrl}">OpenHub</a></footer>`,
  );

  return documentHtml(`<article class="card">${parts.join("")}</article>`, {
    title: `${author.name ?? author.login} on OpenHub`,
    theme,
    head: shareMeta(post, origin) + openPostScript(`${origin}/posts/${post._id}`),
  });
}

/**
 * An embed opened on its own rather than framed (a link tapped on X, say)
 * goes on to the post's page. Crawlers run no script, so they still read
 * the share tags above.
 */
export function openPostScript(postUrl: string): string {
  return `<script>if(window.top===window.self)location.replace(${JSON.stringify(postUrl).replace(/</g, "\\u003c")})</script>`;
}

const upperFirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Link-preview tags for an embed's own address, so pasting it on X, LinkedIn
 * or Slack unfurls into the post's share card (the same image and words as
 * `/posts/<id>`, served at a fixed address), with the post as the canonical page.
 */
export function shareMeta(post: PostView, origin: string): string {
  const url = `${origin}/posts/${post._id}`;
  const image = `${origin}/embed/posts/${post._id}/image`;
  const author = post.author!;
  const source = post.sources[0];
  const title = `@${author.login}${source ? ` on ${source.owner}/${source.repo}` : ""}`;
  const description =
    cardText(post.body, 200) ||
    (source
      ? upperFirst(`${formatRangesLabel(rangesOf(source))} of ${source.path} in ${source.owner}/${source.repo}`)
      : "") ||
    `A post by @${author.login} on OpenHub.`;
  const tags: [string, string, string][] = [
    ["property", "og:type", "article"],
    ["property", "og:site_name", SITE_NAME],
    ["property", "og:title", title],
    ["property", "og:description", description],
    ["property", "og:url", url],
    ["property", "og:image", image],
    ["property", "og:image:width", "1200"],
    ["property", "og:image:height", "630"],
    ["property", "og:image:alt", "A post on OpenHub"],
    ["name", "twitter:card", "summary_large_image"],
    ["name", "twitter:title", title],
    ["name", "twitter:description", description],
    ["name", "twitter:image", image],
  ];
  return (
    `<link rel="canonical" href="${escapeHtml(url)}">` +
    tags.map(([attr, key, value]) => `<meta ${attr}="${key}" content="${escapeHtml(value)}">`).join("")
  );
}

/** For a post that is missing, removed, held or hidden. */
export function embedUnavailableHtml(origin: string, theme: "light" | "dark" | null): string {
  return documentHtml(
    `<article class="card"><p class="unavailable">This post is unavailable.</p><footer><a class="open" href="${origin}">OpenHub</a></footer></article>`,
    { title: "OpenHub", theme },
  );
}

function documentHtml(
  body: string,
  { title, theme, head = "" }: { title: string; theme: "light" | "dark" | null; head?: string },
): string {
  return `<!doctype html><html lang="en"${theme ? ` class="${theme}"` : ""}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${escapeHtml(
    title,
  )}</title>${head}<base target="_blank"><style>${CSS}</style></head><body>${body}<script>${SCRIPT}</script></body></html>`;
}

const SCRIPT = `(function(){function s(){parent.postMessage({type:${JSON.stringify(
  EMBED_HEIGHT_MESSAGE,
)},height:Math.ceil(document.body.getBoundingClientRect().height)},"*")}if(window.ResizeObserver)new ResizeObserver(s).observe(document.body);addEventListener("load",s);s()})();`;

const LIGHT =
  "--bg:#faf9f6;--surface:#fff;--sunken:#f3f1ec;--ink:#1f1e1c;--ink2:#57534e;--ink3:#716c64;--line:#e8e5df;--accent:#1f4fd1;--added:#e3f4e8;--removed:#fbe9e7;--addink:#2f855a;--delink:#b42318";
const DARK =
  "--bg:#151412;--surface:#1b1a18;--sunken:#100f0e;--ink:#ecebe6;--ink2:#b6b1a8;--ink3:#938e86;--line:#2a2825;--accent:#8aa7ff;--added:#15301f;--removed:#3a1c19;--addink:#5fcf8f;--delink:#f08a80";

const CSS = `:root{${LIGHT};color-scheme:light}
@media (prefers-color-scheme:dark){:root:not(.light){${DARK};color-scheme:dark}:root:not(.light) .shiki span{color:var(--shiki-dark)!important}}
:root.dark{${DARK};color-scheme:dark}:root.dark .shiki span{color:var(--shiki-dark)!important}
*{box-sizing:border-box}html,body{margin:0;background:transparent}
body{font:15px/1.45 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--ink)}
a{color:inherit;text-decoration:none}
.card{background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:16px;overflow:hidden}
header{display:flex;align-items:center;gap:10px}
.who{display:flex;align-items:center;gap:10px;min-width:0;flex:1}
.avatar{width:36px;height:36px;border-radius:50%;flex-shrink:0;background:var(--sunken);object-fit:cover}
.initial{display:flex;align-items:center;justify-content:center;font-weight:600;color:var(--ink2);border:1px solid var(--line)}
.names{display:flex;flex-direction:column;min-width:0}
.name{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.login,.context,.small,.meta{color:var(--ink3);font-size:13px}
.login{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mark{color:var(--ink);display:flex;padding:4px;border-radius:8px}.mark:hover{background:var(--sunken)}
.context{margin:10px 0 0}.context a{color:var(--accent)}
.body{font:18px/1.5 Newsreader,Charter,Georgia,"Times New Roman",serif;margin-top:10px;overflow-wrap:anywhere}
.body p{margin:0 0 .6em}.body p:last-child{margin-bottom:0}
.body a{color:var(--accent)}.body a:hover{text-decoration:underline}
.body code{font:.82em ui-monospace,SFMono-Regular,Menlo,monospace;background:var(--sunken);padding:.1em .3em;border-radius:4px}
.body pre{background:var(--sunken);padding:10px;border-radius:8px;overflow:auto}.body pre code{background:none;padding:0}
.body blockquote{margin:0 0 .6em;padding-left:12px;border-left:2px solid var(--line);color:var(--ink2)}
.body ul,.body ol{margin:0 0 .6em;padding-left:1.3em}
.code{margin:12px 0 0;border:1px solid var(--line);border-radius:12px;overflow:hidden;background:var(--surface)}
figcaption{display:flex;align-items:center;gap:8px;padding:8px 12px;border-bottom:1px solid var(--line);font-size:13px;color:var(--ink2)}
figcaption>a:first-child{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
figcaption b{color:var(--ink);font-weight:600}
.gh{color:var(--ink3);padding:0 4px}.gh:hover{color:var(--ink)}
.pill{border:1px solid var(--line);border-radius:99px;padding:0 8px;font-size:12px}
.add{color:var(--addink);font-family:ui-monospace,monospace}.del{color:var(--delink);font-family:ui-monospace,monospace}
.lines,.rows{max-height:420px;overflow:auto;font:12.5px/1.6 ui-monospace,SFMono-Regular,Menlo,monospace;padding:6px 0}
.lines pre{margin:0;background:none!important}.lines pre,.lines code{display:block;white-space:normal}
.lines .line{display:block;padding-right:12px;white-space:pre}
.lines .line::before{counter-increment:line;content:counter(line);display:inline-block;width:3.2em;padding-right:1em;text-align:right;color:var(--ink3)}
.shiki span{color:var(--shiki-light)}
.row{display:flex;white-space:pre;padding-right:12px}.row .n{width:3.2em;padding-right:.6em;text-align:right;color:var(--ink3);flex-shrink:0}
.row .sign{width:1.2em;flex-shrink:0}.row.add{background:var(--added)}.row.add .sign{color:var(--addink)}
.row.del{background:var(--removed)}.row.del .sign{color:var(--delink)}.row.hunk{background:var(--sunken);color:var(--ink3)}
.meta{padding:6px 12px;border-top:1px solid var(--line);font-family:ui-monospace,monospace;font-size:11.5px}.meta a{color:var(--accent)}
.images{display:grid;gap:2px;margin-top:12px;border-radius:12px;overflow:hidden;border:1px solid var(--line)}
.images img{width:100%;height:100%;object-fit:cover;display:block;max-height:420px}
.images.n2,.images.n4{grid-template-columns:1fr 1fr}.images.n3{grid-template-columns:2fr 1fr}.images.n3 img:first-child{grid-row:span 2}
.images.n2 img,.images.n3 img,.images.n4 img{aspect-ratio:4/3}
.video{margin-top:12px;border-radius:12px;overflow:hidden;border:1px solid var(--line);background:#000}
.video video{display:block;width:100%;aspect-ratio:16/9;max-height:420px}
.poll{margin-top:12px;display:flex;flex-direction:column;gap:6px}
.opt{position:relative;display:flex;align-items:center;height:34px;border:1px solid var(--line);border-radius:8px;padding:0 10px;overflow:hidden}
.opt .bar{position:absolute;inset:0 auto 0 0;background:var(--sunken)}.opt.lead .bar{background:color-mix(in srgb,var(--accent) 18%,transparent)}
.opt .label{position:relative;flex:1}.opt.lead .label{font-weight:600}.opt .pct{position:relative;color:var(--ink2);font-size:13px}
.ocode{margin:-2px 0 2px 10px;font:11.5px ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--ink3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.ocode:hover{color:var(--accent)}
.poll .small{margin:2px 0 0}.poll .small a{color:var(--accent)}
.quoted{display:flex;flex-direction:column;gap:4px;margin-top:12px;border:1px solid var(--line);border-radius:12px;padding:10px 12px}
.quoted b{color:var(--ink)}.qbody{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.unavailable{margin:12px 0 0;background:var(--sunken);border-radius:99px;padding:8px 14px;color:var(--ink2);font-size:14px}
footer{display:flex;align-items:center;gap:16px;margin-top:12px;color:var(--ink2);font-size:13px}
footer a{display:flex;align-items:center;gap:5px}footer a:hover{color:var(--ink)}
footer .open{margin-left:auto;font:16px Newsreader,Charter,Georgia,serif;color:var(--ink)}`;
