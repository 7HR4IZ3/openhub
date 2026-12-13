import Link from "next/link";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { POST_ELEMENTS, remarkLinks, shortLabel } from "@/lib/post-markdown";
import { readerUrlForGitHub } from "@/lib/source";
import { cn } from "@/lib/utils";

/**
 * Post text: a small, safe Markdown subset (no images or headings), with
 * @mentions and #hashtags linked, and links to GitHub code opened in the reader.
 */
export function PostBody({ text, className }: { text: string; className?: string }) {
  return (
    <div className={cn("prose-post", className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkLinks]}
        allowedElements={POST_ELEMENTS}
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
