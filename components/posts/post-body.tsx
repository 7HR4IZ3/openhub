import Link from "next/link";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { findHashtags, readerUrlForGitHub } from "@/lib/source";
import { cn } from "@/lib/utils";

const ALLOWED = ["p", "a", "em", "strong", "code", "pre", "ul", "ol", "li", "blockquote", "br", "del"];

type MdNode = { type: string; value?: string; url?: string; children?: MdNode[] };

// The same login rule as `extractMentions` in lib/source.ts.
const MENTION = /(^|[^\w@/.-])@([A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38})(?![\w-])/g;

/** Splits a text node into text and links: `@login` to profiles, `#topic` to topic pages. */
function splitLinks(value: string): MdNode[] {
  const found: { index: number; length: number; url: string }[] = [];
  for (const m of value.matchAll(MENTION)) {
    found.push({ index: m.index! + m[1]!.length, length: m[2]!.length + 1, url: `/u/${m[2]}` });
  }
  for (const h of findHashtags(value)) found.push({ index: h.index, length: h.length, url: `/t/${h.topic}` });
  if (found.length === 0) return [{ type: "text", value }];
  found.sort((a, b) => a.index - b.index);
  const out: MdNode[] = [];
  let last = 0;
  for (const f of found) {
    if (f.index < last) continue;
    if (f.index > last) out.push({ type: "text", value: value.slice(last, f.index) });
    out.push({
      type: "link",
      url: f.url,
      children: [{ type: "text", value: value.slice(f.index, f.index + f.length) }],
    });
    last = f.index + f.length;
  }
  if (last < value.length) out.push({ type: "text", value: value.slice(last) });
  return out;
}

/** A bare GitHub link's text, shortened from its reader URL: `owner/repo/…/file#L1-L9`. */
function shortLabel(reader: string): string {
  const [path, hash] = reader.split("#");
  const [, , owner, repo, , , ...rest] = path!.split("/").map((p) => {
    try {
      return decodeURIComponent(p);
    } catch {
      return p;
    }
  });
  const file = rest.length > 1 ? `/…/${rest[rest.length - 1]}` : rest.length === 1 ? `/${rest[0]}` : "";
  return `${owner}/${repo}${file}${hash ? `#${hash}` : ""}`;
}

/** Turns `@login` and `#topic` in prose (not code or existing links) into links. */
function remarkLinks() {
  const walk = (node: MdNode) => {
    if (!node.children) return;
    node.children = node.children.flatMap((child) => {
      if (child.type === "text" && child.value) return splitLinks(child.value);
      if (child.type !== "link" && child.type !== "inlineCode" && child.type !== "code") walk(child);
      return [child];
    });
  };
  return (tree: MdNode) => walk(tree);
}

/**
 * Post text: a small, safe Markdown subset (no images or headings), with
 * @mentions and #hashtags linked, and links to GitHub code opened in the reader.
 */
export function PostBody({ text, className }: { text: string; className?: string }) {
  return (
    <div className={cn("prose-post", className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkLinks]}
        allowedElements={ALLOWED}
        unwrapDisallowed
        components={{
          a: ({ href, children }) => {
            if (href?.startsWith("/u/") || href?.startsWith("/t/"))
              return (
                <Link href={href} className="font-medium">
                  {children}
                </Link>
              );
            // Links to GitHub code open in the reader.
            const reader = href ? readerUrlForGitHub(href) : null;
            if (reader)
              return (
                <Link href={reader}>
                  {children === href ? <span className="font-mono text-[0.85em]">{shortLabel(reader)}</span> : children}
                </Link>
              );
            return (
              <a href={href} target="_blank" rel="noopener noreferrer nofollow ugc">
                {children}
              </a>
            );
          },
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
}
