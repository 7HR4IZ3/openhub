import { findHashtags } from "@/lib/source";

/*
 * Post text: the small Markdown subset posts allow, parsed without a
 * Markdown library so every feed card stays cheap to render in the browser.
 * It follows CommonMark and GitHub's extensions (strikethrough, bare links)
 * for what posts may use: paragraphs, emphasis, strong, strikethrough, code
 * spans and blocks, lists, quotes, links and line breaks. Headings render
 * as their plain text; images and rules don't render. Two things differ
 * from GitHub on purpose: tables and task-list boxes stay as the text that
 * was typed, and raw HTML shows as text.
 * `@login` and `#topic` become links, as before (`lib/post-markdown.ts`).
 */

export type Inline =
  | { t: "text"; v: string }
  | { t: "em" | "strong" | "del"; c: Inline[] }
  | { t: "code"; v: string }
  | { t: "link"; href: string; c: Inline[] }
  | { t: "br" };

export type Block =
  | { t: "p"; c: Inline[] }
  /** A heading's text, shown without a heading. */
  | { t: "bare"; c: Inline[] }
  | { t: "pre"; lang: string | null; v: string }
  | { t: "list"; ordered: boolean; start: number; tight: boolean; items: Block[][] }
  | { t: "quote"; c: Block[] };

/** Very long posts stop being parsed for formatting past this. */
const MAX_TEXT = 20_000;

const PUNCT = /[\p{P}\p{S}]/u;
const SPACE = /\s/u;
const ASCII_PUNCT = /[!-/:-@[-`{-~]/;

// ---------------------------------------------------------------- blocks

const FENCE = /^( {0,3})(`{3,}|~{3,})(.*)$/;
const ATX = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/;
const RULE = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const QUOTE = /^ {0,3}> ?/;
const BULLET = /^( {0,3})([-+*])(?:([ \t]+)(.*)|$)/;
const ORDERED = /^( {0,3})(\d{1,9})([.)])(?:([ \t]+)(.*)|$)/;
const SETEXT = /^ {0,3}(?:=+|-+)[ \t]*$/;

const blank = (line: string) => /^[ \t]*$/.test(line);

/** Expands leading tabs to spaces (tab stops of 4), as CommonMark does for indentation. */
function untab(line: string): string {
  if (!line.includes("\t")) return line;
  let out = "";
  let col = 0;
  let i = 0;
  for (; i < line.length; i++) {
    const c = line[i];
    if (c === "\t") {
      const n = 4 - (col % 4);
      out += " ".repeat(n);
      col += n;
    } else if (c === " ") {
      out += c;
      col++;
    } else break;
  }
  return out + line.slice(i);
}

const indentOf = (line: string) => line.length - line.trimStart().length;

type Marker = { ordered: boolean; ch: string; start: number; width: number; rest: string };

function listMarker(line: string): Marker | null {
  const b = BULLET.exec(line);
  if (b) {
    if (RULE.test(line)) return null;
    const spaces = b[3] ?? "";
    const pad = b[4] === undefined || spaces.length > 4 ? 1 : spaces.length;
    const rest = b[4] === undefined ? "" : spaces.length > 4 ? spaces.slice(1) + b[4] : b[4];
    return { ordered: false, ch: b[2]!, start: 1, width: b[1]!.length + 1 + pad, rest };
  }
  const o = ORDERED.exec(line);
  if (o) {
    const spaces = o[4] ?? "";
    const pad = o[5] === undefined || spaces.length > 4 ? 1 : spaces.length;
    const rest = o[5] === undefined ? "" : spaces.length > 4 ? spaces.slice(1) + o[5] : o[5];
    return {
      ordered: true,
      ch: o[3]!,
      start: Number(o[2]),
      width: o[1]!.length + o[2]!.length + 1 + pad,
      rest,
    };
  }
  return null;
}

/** Whether a line starts a block that ends a paragraph. */
function interrupts(line: string): boolean {
  const fence = FENCE.exec(line);
  if (fence && !(fence[2]![0] === "`" && fence[3]!.includes("`"))) return true;
  if (ATX.test(line) || RULE.test(line) || QUOTE.test(line)) return true;
  const m = listMarker(line);
  // A list interrupts a paragraph only when its item has text, and an ordered one starts at 1.
  return !!m && m.rest.trim() !== "" && (!m.ordered || m.start === 1);
}

function parseBlocks(lines: string[]): Block[] {
  const out: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = untab(lines[i]!);
    if (blank(line)) {
      i++;
      continue;
    }

    const fence = FENCE.exec(line);
    if (fence && !(fence[2]![0] === "`" && fence[3]!.includes("`"))) {
      const indent = fence[1]!.length;
      const mark = fence[2]!;
      const close = new RegExp(`^ {0,3}${mark[0] === "`" ? "`" : "~"}{${mark.length},}[ \\t]*$`);
      const body: string[] = [];
      i++;
      while (i < lines.length && !close.test(untab(lines[i]!))) {
        const l = untab(lines[i]!);
        body.push(l.slice(Math.min(indent, indentOf(l))));
        i++;
      }
      i++;
      const lang = unescape(fence[3]!.trim().split(/\s+/)[0] ?? "") || null;
      out.push({ t: "pre", lang, v: body.length ? body.join("\n") + "\n" : "" });
      continue;
    }

    if (indentOf(line) >= 4) {
      const body: string[] = [];
      while (i < lines.length) {
        const l = untab(lines[i]!);
        if (blank(l)) body.push(l.slice(4));
        else if (indentOf(l) >= 4) body.push(l.slice(4));
        else break;
        i++;
      }
      while (body.length && blank(body[body.length - 1]!)) body.pop();
      out.push({ t: "pre", lang: null, v: body.join("\n") + "\n" });
      continue;
    }

    const atx = ATX.exec(line);
    if (atx) {
      out.push({ t: "bare", c: parseInline((atx[2] ?? "").trim()) });
      i++;
      continue;
    }

    if (RULE.test(line)) {
      i++;
      continue;
    }

    if (QUOTE.test(line)) {
      const body: string[] = [];
      let lazyOk = false;
      while (i < lines.length) {
        const l = untab(lines[i]!);
        if (QUOTE.test(l)) {
          const inner = l.replace(QUOTE, "");
          body.push(inner);
          lazyOk = !blank(inner) && !FENCE.test(inner) && indentOf(inner) < 4;
        } else if (lazyOk && !blank(l) && !interrupts(l)) {
          body.push(l);
        } else break;
        i++;
      }
      out.push({ t: "quote", c: parseBlocks(body) });
      continue;
    }

    const marker = listMarker(line);
    if (marker) {
      const items: Block[][] = [];
      let loose = false;
      let current: Marker | null = marker;
      while (current) {
        const body = [current.rest];
        const width = current.rest.trim() === "" ? indentOf(line) + current.width : current.width;
        i++;
        let sawBlank = false;
        let lazyOk = current.rest.trim() !== "";
        while (i < lines.length) {
          const l = untab(lines[i]!);
          if (blank(l)) {
            // An item that starts empty ends at the first blank line.
            if (body.length === 1 && body[0]!.trim() === "") break;
            sawBlank = true;
            body.push("");
            lazyOk = false;
            i++;
            continue;
          }
          if (indentOf(l) >= width) {
            if (sawBlank && body.some((b) => b.trim() !== "")) loose = true;
            body.push(l.slice(width));
            sawBlank = false;
            lazyOk = true;
            i++;
            continue;
          }
          if (lazyOk && !interrupts(l) && !listMarker(l)) {
            body.push(l.trim());
            i++;
            continue;
          }
          break;
        }
        while (body.length && blank(body[body.length - 1]!)) body.pop();
        items.push(parseBlocks(body));
        // The next item must be the same kind of list to continue it.
        const next = i < lines.length ? listMarker(untab(lines[i]!)) : null;
        if (next && next.ordered === marker.ordered && next.ch === marker.ch) {
          if (sawBlank) loose = true;
          current = next;
        } else {
          current = null;
        }
      }
      // A blank line between blocks of one item also makes the list loose.
      out.push({ t: "list", ordered: marker.ordered, start: marker.start, tight: !loose, items });
      continue;
    }

    // A paragraph, or a heading underlined with = or -.
    const para = [line.trimStart()];
    i++;
    let heading = false;
    while (i < lines.length) {
      const l = untab(lines[i]!);
      if (blank(l)) break;
      if (SETEXT.test(l)) {
        heading = true;
        i++;
        break;
      }
      if (interrupts(l)) break;
      para.push(l.trimStart());
      i++;
    }
    const text = para.join("\n").replace(/[ \t]+$/, "");
    out.push({ t: heading ? "bare" : "p", c: parseInline(text) });
  }
  return out;
}

// ---------------------------------------------------------------- inline

type Delim = { t: "delim"; ch: string; n: number; orig: number; open: boolean; close: boolean };
type Tok = Inline | Delim;

const isPunct = (c: string | undefined) => c !== undefined && PUNCT.test(c);
const isSpace = (c: string | undefined) => c === undefined || SPACE.test(c);

function unescape(s: string): string {
  return s.replace(/\\([!-/:-@[-`{-~])/g, "$1");
}

/** Removes `javascript:` and other schemes a link must not use. */
export function safeUrl(url: string): string {
  const colon = url.indexOf(":");
  const q = url.indexOf("?");
  const hash = url.indexOf("#");
  const slash = url.indexOf("/");
  if (
    colon < 0 ||
    (slash > -1 && colon > slash) ||
    (q > -1 && colon > q) ||
    (hash > -1 && colon > hash) ||
    /^(https?|ircs?|mailto|xmpp)$/i.test(url.slice(0, colon))
  ) {
    return url;
  }
  return "";
}

/** Percent-encodes characters a URL can't hold as written, like CommonMark renderers do. */
function encodeUrl(url: string): string {
  return url.replace(/%(?![\da-fA-F]{2})|[^!#$&-;=?-[\]_a-z~%]+/g, (s) => (s === "%" ? "%25" : encodeURI(s)));
}

/** The end of a code span starting with `n` backticks at `from`, or -1. */
function closingTicks(s: string, from: number, n: number): number {
  let i = from;
  while (i < s.length) {
    const j = s.indexOf("`", i);
    if (j < 0) return -1;
    let k = j;
    while (s[k] === "`") k++;
    if (k - j === n) return j;
    i = k;
  }
  return -1;
}

/** Finds `[text](destination "title")` starting at `start` (the `[`). */
function matchLink(s: string, start: number): { text: string; href: string; end: number } | null {
  let depth = 0;
  let i = start;
  for (; i < s.length; i++) {
    const c = s[i];
    if (c === "\\") {
      i++;
      continue;
    }
    if (c === "`") {
      let n = 0;
      while (s[i + n] === "`") n++;
      const end = closingTicks(s, i + n, n);
      if (end >= 0) i = end + n - 1;
      else i += n - 1;
      continue;
    }
    if (c === "[") depth++;
    else if (c === "]" && --depth === 0) break;
  }
  if (i >= s.length || s[i + 1] !== "(") return null;
  const text = s.slice(start + 1, i);
  let j = i + 2;
  while (s[j] === " " || s[j] === "\t" || s[j] === "\n") j++;
  let href = "";
  if (s[j] === "<") {
    const close = s.indexOf(">", j);
    if (close < 0 || s.slice(j + 1, close).includes("\n")) return null;
    href = s.slice(j + 1, close);
    j = close + 1;
  } else {
    let parens = 0;
    const from = j;
    for (; j < s.length; j++) {
      const c = s[j]!;
      if (c === "\\" && ASCII_PUNCT.test(s[j + 1] ?? "")) {
        j++;
        continue;
      }
      if (c === "(") parens++;
      else if (c === ")") {
        if (parens === 0) break;
        parens--;
      } else if (/\s/.test(c) || c.charCodeAt(0) < 0x20) break;
    }
    href = s.slice(from, j);
  }
  while (s[j] === " " || s[j] === "\t" || s[j] === "\n") j++;
  const quote = s[j];
  if (quote === '"' || quote === "'" || quote === "(") {
    const closer = quote === "(" ? ")" : quote;
    let k = j + 1;
    for (; k < s.length && s[k] !== closer; k++) if (s[k] === "\\") k++;
    if (k >= s.length) return null;
    j = k + 1;
    while (s[j] === " " || s[j] === "\t" || s[j] === "\n") j++;
  }
  if (s[j] !== ")") return null;
  return { text, href: unescape(href), end: j + 1 };
}

const URL_START = /^(https?:\/\/|www(?=\.))([\w\-.]+)([^\t\n\r ]*)/i;

/** GitHub's bare-link rules: where a link written as plain text ends. */
function splitUrl(url: string): [string, string] {
  let index = url.length;
  while (index > 0 && `!"&'),.:;<>?]}`.includes(url[index - 1]!)) index--;
  if (index === url.length) return [url, ""];
  let trail = url.slice(index);
  let head = url.slice(0, index);
  const opening = head.split("(").length - 1;
  let closing = head.split(")").length - 1;
  let at = trail.indexOf(")");
  while (at !== -1 && opening > closing) {
    head += trail.slice(0, at + 1);
    trail = trail.slice(at + 1);
    at = trail.indexOf(")");
    closing++;
  }
  return [head, trail];
}

function correctDomain(domain: string): boolean {
  if (!/[^._]/.test(domain)) return false;
  const parts = domain.split(".");
  for (const part of [parts[parts.length - 1], parts[parts.length - 2]]) {
    if (part && (part.includes("_") || !/[\dA-Za-z]/.test(part))) return false;
  }
  return true;
}

/** A bare `http(s)://` or `www.` link at `i`, if one starts there. */
function matchBareUrl(s: string, i: number): { href: string; text: string; length: number } | null {
  const prev = s[i - 1];
  if (prev !== undefined && /[\da-z]/i.test(prev)) return null;
  const m = URL_START.exec(s.slice(i));
  if (!m) return null;
  let protocol = m[1]!;
  let domain = m[2]!;
  let prefix = "";
  if (/^w/i.test(protocol)) {
    domain = protocol + domain;
    protocol = "";
    prefix = "http://";
  }
  if (isPunct(domain[0]) || !correctDomain(domain)) return null;
  const [url] = splitUrl(domain + m[3]!);
  return { href: prefix + protocol + url, text: protocol + url, length: protocol.length + url.length };
}

const EMAIL = /^([\w+\-.]+)@([\w-]+(?:\.[\w-]+)+)/;

/** Turns text into inline nodes: code, links, breaks, and emphasis. */
function parseInline(s: string, inLink = false): Inline[] {
  const toks: Tok[] = [];
  let buf = "";
  const flush = () => {
    if (buf) toks.push({ t: "text", v: buf });
    buf = "";
  };
  let i = 0;
  while (i < s.length) {
    const c = s[i]!;
    if (c === "\\") {
      const next = s[i + 1];
      if (next === "\n") {
        flush();
        toks.push({ t: "br" });
        i += 2;
        while (s[i] === " " || s[i] === "\t") i++;
        continue;
      }
      if (next !== undefined && ASCII_PUNCT.test(next)) {
        buf += next;
        i += 2;
        continue;
      }
      buf += c;
      i++;
      continue;
    }
    if (c === "`") {
      let n = 0;
      while (s[i + n] === "`") n++;
      const end = closingTicks(s, i + n, n);
      if (end < 0) {
        buf += "`".repeat(n);
        i += n;
        continue;
      }
      let code = s.slice(i + n, end).replace(/\n/g, " ");
      if (code.length > 2 && code[0] === " " && code[code.length - 1] === " " && code.trim() !== "") {
        code = code.slice(1, -1);
      }
      flush();
      toks.push({ t: "code", v: code });
      i = end + n;
      continue;
    }
    if (c === "\n") {
      const hard = / {2,}$/.test(buf);
      buf = buf.replace(/[ \t]+$/, "");
      if (hard) {
        flush();
        toks.push({ t: "br" });
      } else {
        buf += "\n";
      }
      i++;
      while (s[i] === " " || s[i] === "\t") i++;
      continue;
    }
    if (c === "*" || c === "_" || c === "~") {
      let n = 0;
      while (s[i + n] === c) n++;
      if (c === "~" && n > 2) {
        buf += c.repeat(n);
        i += n;
        continue;
      }
      const before = s[i - 1];
      const after = s[i + n];
      const left = !isSpace(after) && (!isPunct(after) || isSpace(before) || isPunct(before));
      const right = !isSpace(before) && (!isPunct(before) || isSpace(after) || isPunct(after));
      let open = left;
      let close = right;
      if (c === "_") {
        open = left && (!right || isPunct(before));
        close = right && (!left || isPunct(after));
      }
      flush();
      toks.push({ t: "delim", ch: c, n, orig: n, open, close });
      i += n;
      continue;
    }
    if (c === "!" && s[i + 1] === "[") {
      // Images don't render in posts, as before.
      const image = matchLink(s, i + 1);
      if (image) {
        i = image.end;
        continue;
      }
    }
    if (c === "[" && !inLink) {
      const link = matchLink(s, i);
      if (link) {
        flush();
        toks.push({ t: "link", href: encodeUrl(safeUrl(link.href)), c: parseInline(link.text, true) });
        i = link.end;
        continue;
      }
    }
    if (c === "<") {
      const auto = /^<([A-Za-z][A-Za-z0-9+.-]{1,31}:[^\s<>]*)>/.exec(s.slice(i));
      if (auto && !inLink) {
        flush();
        toks.push({ t: "link", href: encodeUrl(safeUrl(auto[1]!)), c: [{ t: "text", v: auto[1]! }] });
        i += auto[0].length;
        continue;
      }
      const mail =
        /^<([a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*)>/.exec(
          s.slice(i),
        );
      if (mail && !inLink) {
        flush();
        toks.push({ t: "link", href: encodeUrl(`mailto:${mail[1]}`), c: [{ t: "text", v: mail[1]! }] });
        i += mail[0].length;
        continue;
      }
    }
    if (!inLink && (c === "h" || c === "H" || c === "w" || c === "W")) {
      const bare = matchBareUrl(s, i);
      if (bare) {
        flush();
        toks.push({ t: "link", href: encodeUrl(bare.href), c: [{ t: "text", v: bare.text }] });
        i += bare.length;
        continue;
      }
    }
    if (!inLink && c === "@" && buf) {
      // A bare email address: the part before `@` is already in the buffer.
      const local = /[\w+\-.]+$/.exec(buf);
      const domain = EMAIL.exec(`x@${s.slice(i + 1)}`);
      if (local && domain && !/[\d\-_]$/.test(domain[2]!)) {
        const before = buf.slice(0, buf.length - local[0].length);
        const prev = before[before.length - 1];
        if (!prev || !/[\w+\-.@]/.test(prev)) {
          const address = `${local[0]}@${domain[2]}`;
          buf = before;
          flush();
          toks.push({ t: "link", href: encodeUrl(`mailto:${address}`), c: [{ t: "text", v: address }] });
          i += 1 + domain[2]!.length;
          continue;
        }
      }
    }
    buf += c;
    i++;
  }
  flush();
  return emphasis(toks);
}

function delimText(d: Delim): Inline {
  return { t: "text", v: d.ch.repeat(d.n) };
}

/** Joins neighbouring text nodes. */
function merge(nodes: Inline[]): Inline[] {
  const out: Inline[] = [];
  for (const n of nodes) {
    const last = out[out.length - 1];
    if (n.t === "text" && last?.t === "text") last.v += n.v;
    else if (n.t !== "text" || n.v) out.push(n);
  }
  return out;
}

/** CommonMark's "process emphasis": pairs `*`, `_` and `~` runs into em, strong and del. */
function emphasis(toks: Tok[]): Inline[] {
  let ci = 0;
  while (ci < toks.length) {
    const closer = toks[ci]!;
    if (closer.t !== "delim" || !closer.close) {
      ci++;
      continue;
    }
    let found = -1;
    for (let oi = ci - 1; oi >= 0; oi--) {
      const o = toks[oi]!;
      if (o.t !== "delim" || o.ch !== closer.ch || !o.open) continue;
      if (closer.ch === "~") {
        if (o.n !== closer.n) continue;
      } else if (
        (o.open && o.close) || (closer.open && closer.close)
          ? (o.orig + closer.orig) % 3 === 0 && !(o.orig % 3 === 0 && closer.orig % 3 === 0)
          : false
      ) {
        continue;
      }
      found = oi;
      break;
    }
    if (found < 0) {
      if (!closer.open) toks[ci] = delimText(closer);
      ci++;
      continue;
    }
    const opener = toks[found] as Delim;
    const use = closer.ch === "~" ? closer.n : opener.n >= 2 && closer.n >= 2 ? 2 : 1;
    const inner = merge(toks.slice(found + 1, ci).map((t) => (t.t === "delim" ? delimText(t) : t)));
    const node: Inline = { t: closer.ch === "~" ? "del" : use === 2 ? "strong" : "em", c: inner };
    opener.n -= use;
    closer.n -= use;
    const before: Tok[] = opener.n > 0 ? [opener] : [];
    const after: Tok[] = closer.n > 0 ? [closer] : [];
    toks.splice(found, ci - found + 1, ...before, node, ...after);
    ci = found + before.length + 1;
  }
  return merge(toks.map((t) => (t.t === "delim" ? delimText(t) : t)));
}

// ---------------------------------------------------------------- mentions and hashtags

// The same login rule as `extractMentions` in lib/source.ts.
const MENTION = /(^|[^\w@/.-])@([A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38})(?![\w-])/g;

function splitText(value: string): Inline[] {
  const found: { index: number; length: number; url: string }[] = [];
  for (const m of value.matchAll(MENTION)) {
    found.push({ index: m.index! + m[1]!.length, length: m[2]!.length + 1, url: `/u/${m[2]}` });
  }
  for (const h of findHashtags(value)) found.push({ index: h.index, length: h.length, url: `/t/${h.topic}` });
  if (found.length === 0) return [{ t: "text", v: value }];
  found.sort((a, b) => a.index - b.index);
  const out: Inline[] = [];
  let last = 0;
  for (const f of found) {
    if (f.index < last) continue;
    if (f.index > last) out.push({ t: "text", v: value.slice(last, f.index) });
    out.push({ t: "link", href: f.url, c: [{ t: "text", v: value.slice(f.index, f.index + f.length) }] });
    last = f.index + f.length;
  }
  if (last < value.length) out.push({ t: "text", v: value.slice(last) });
  return out;
}

function linkInline(nodes: Inline[]): Inline[] {
  return nodes.flatMap((n): Inline[] => {
    if (n.t === "text") return splitText(n.v);
    if (n.t === "em" || n.t === "strong" || n.t === "del") return [{ ...n, c: linkInline(n.c) }];
    return [n];
  });
}

function linkBlocks(blocks: Block[]): Block[] {
  return blocks.map((b): Block => {
    if (b.t === "p" || b.t === "bare") return { ...b, c: linkInline(b.c) };
    if (b.t === "quote") return { ...b, c: linkBlocks(b.c) };
    if (b.t === "list") return { ...b, items: b.items.map(linkBlocks) };
    return b;
  });
}

/** Parses post text into blocks, with `@login` and `#topic` linked. */
export function parsePostText(text: string): Block[] {
  if (text.length > MAX_TEXT) {
    return [{ t: "p", c: [{ t: "text", v: text }] }];
  }
  const lines = text
    .replace(/\r\n?/g, "\n")
    .replace(/\u0000/g, "�")
    .split("\n");
  return linkBlocks(parseBlocks(lines));
}
