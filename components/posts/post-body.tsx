import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import { shortLabel } from "@/lib/post-markdown";
import { parsePostText, type Block, type Inline } from "@/lib/post-text";
import { readerUrlForGitHub } from "@/lib/source";
import { cn } from "@/lib/utils";

function plain(nodes: Inline[]): string {
  return nodes.map((n) => (n.t === "text" || n.t === "code" ? n.v : "c" in n ? plain(n.c) : "")).join("");
}

function PostLink({ href, nodes, children }: { href: string; nodes: Inline[]; children: ReactNode }) {
  if (href.startsWith("/u/") || href.startsWith("/t/"))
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
        {plain(nodes) === href ? <span className="font-mono text-[0.85em]">{shortLabel(reader)}</span> : children}
      </Link>
    );
  return (
    <a href={href} target="_blank" rel="noopener noreferrer nofollow ugc">
      {children}
    </a>
  );
}

function inlines(nodes: Inline[]): ReactNode[] {
  return nodes.map((n, i) => {
    switch (n.t) {
      case "text":
        return n.v;
      case "code":
        return <code key={i}>{n.v}</code>;
      case "br":
        return <br key={i} />;
      case "em":
        return <em key={i}>{inlines(n.c)}</em>;
      case "strong":
        return <strong key={i}>{inlines(n.c)}</strong>;
      case "del":
        return <del key={i}>{inlines(n.c)}</del>;
      case "link":
        return (
          <PostLink key={i} href={n.href} nodes={n.c}>
            {inlines(n.c)}
          </PostLink>
        );
    }
  });
}

function blocks(list: Block[], tight = false): ReactNode[] {
  return list.map((b, i) => {
    switch (b.t) {
      case "p":
        return tight ? <Fragment key={i}>{inlines(b.c)}</Fragment> : <p key={i}>{inlines(b.c)}</p>;
      case "bare":
        return <Fragment key={i}>{inlines(b.c)}</Fragment>;
      case "pre":
        return (
          <pre key={i}>
            <code className={b.lang ? `language-${b.lang}` : undefined}>{b.v}</code>
          </pre>
        );
      case "quote":
        return <blockquote key={i}>{blocks(b.c)}</blockquote>;
      case "list": {
        const items = b.items.map((item, j) => <li key={j}>{blocks(item, b.tight)}</li>);
        return b.ordered ? (
          <ol key={i} start={b.start === 1 ? undefined : b.start}>
            {items}
          </ol>
        ) : (
          <ul key={i}>{items}</ul>
        );
      }
    }
  });
}

/**
 * Post text: a small, safe Markdown subset (no images or headings), with
 * @mentions and #hashtags linked, and links to GitHub code opened in the
 * reader. Parsed by `lib/post-text.ts`, small enough for every feed card.
 */
export function PostBody({ text, className }: { text: string; className?: string }) {
  return <div className={cn("prose-post", className)}>{blocks(parsePostText(text))}</div>;
}
