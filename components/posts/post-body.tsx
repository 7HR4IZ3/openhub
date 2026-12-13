import Link from "next/link";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { cn } from "@/lib/utils";

const ALLOWED = ["p", "a", "em", "strong", "code", "pre", "ul", "ol", "li", "blockquote", "br", "del"];

type MdNode = { type: string; value?: string; url?: string; children?: MdNode[] };

// The same login rule as `extractMentions` in lib/source.ts.
const MENTION = /(^|[^\w@/.-])@([A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38})(?![\w-])/g;

function splitMentions(value: string): MdNode[] {
  const out: MdNode[] = [];
  let last = 0;
  for (const m of value.matchAll(MENTION)) {
    const start = m.index! + m[1]!.length;
    if (start > last) out.push({ type: "text", value: value.slice(last, start) });
    out.push({ type: "link", url: `/u/${m[2]}`, children: [{ type: "text", value: `@${m[2]}` }] });
    last = start + m[2]!.length + 1;
  }
  if (last === 0) return [{ type: "text", value }];
  if (last < value.length) out.push({ type: "text", value: value.slice(last) });
  return out;
}

/** Turns `@login` in prose (not code or existing links) into profile links. */
function remarkMentions() {
  const walk = (node: MdNode) => {
    if (!node.children) return;
    node.children = node.children.flatMap((child) => {
      if (child.type === "text" && child.value) return splitMentions(child.value);
      if (child.type !== "link" && child.type !== "inlineCode" && child.type !== "code") walk(child);
      return [child];
    });
  };
  return (tree: MdNode) => walk(tree);
}

/** Post text: a small, safe Markdown subset (no images or headings), with @mentions linked. */
export function PostBody({ text, className }: { text: string; className?: string }) {
  return (
    <div className={cn("prose-post", className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMentions]}
        allowedElements={ALLOWED}
        unwrapDisallowed
        components={{
          a: ({ href, children }) =>
            href?.startsWith("/u/") ? (
              <Link href={href} className="font-medium">
                {children}
              </Link>
            ) : (
              <a href={href} target="_blank" rel="noopener noreferrer nofollow ugc">
                {children}
              </a>
            ),
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
}
