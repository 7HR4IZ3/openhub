import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { cn } from "@/lib/utils";

const ALLOWED = ["p", "a", "em", "strong", "code", "pre", "ul", "ol", "li", "blockquote", "br", "del"];

/** Post and comment text: a small, safe Markdown subset (no images or headings). */
export function PostBody({ text, className }: { text: string; className?: string }) {
  return (
    <div className={cn("prose-post", className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        allowedElements={ALLOWED}
        unwrapDisallowed
        components={{
          a: ({ href, children }) => (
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
