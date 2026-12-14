import ReactMarkdown from "react-markdown";
import rehypeRaw from "rehype-raw";
import rehypeSanitize from "rehype-sanitize";
import remarkGfm from "remark-gfm";
import { encodePath, readerBlobUrl, readerTreeUrl } from "@/lib/source";
import { codeParts } from "@/lib/utils";

/** Resolves `target` relative to the directory `baseDir` ("" for root). */
function resolveRepoPath(baseDir: string, target: string): string | null {
  const parts = target.startsWith("/") ? [] : baseDir.split("/").filter(Boolean);
  for (const seg of target.replace(/^\//, "").split("/")) {
    if (seg === "" || seg === ".") continue;
    if (seg === "..") {
      if (parts.length === 0) return null;
      parts.pop();
    } else parts.push(seg);
  }
  return parts.join("/");
}

/**
 * Renders a repository Markdown document (usually a README). Raw HTML is
 * allowed but sanitized; relative links open in the reader and relative
 * images load from GitHub at the same commit.
 */
export function MarkdownDoc({
  text,
  owner,
  repo,
  sha,
  dir,
}: {
  text: string;
  owner: string;
  repo: string;
  sha: string;
  /** Directory containing the document, for resolving relative paths. */
  dir: string;
}) {
  const transform = (url: string, key: string) => {
    if (/^(https?:|mailto:|#)/i.test(url)) return url;
    if (/^[a-z][a-z0-9+.-]*:/i.test(url)) return ""; // javascript:, data:, etc.
    const [pathPart = "", hash] = url.split("#", 2);
    const clean = decodeURIComponent(pathPart.split("?")[0] ?? "");
    const resolved = resolveRepoPath(dir, clean);
    if (resolved === null) return "";
    if (key === "src") {
      return `https://raw.githubusercontent.com/${owner}/${repo}/${sha}/${encodePath(resolved)}`;
    }
    const isDir = clean.endsWith("/") || resolved === "";
    const href = isDir ? readerTreeUrl(owner, repo, sha, resolved) : readerBlobUrl(owner, repo, sha, resolved);
    return hash ? `${href}#${hash}` : href;
  };

  return (
    <div className="prose-doc">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeRaw, rehypeSanitize]}
        urlTransform={transform}
        components={{
          a: ({ href, children }) =>
            href?.startsWith("http") ? (
              <a href={href} target="_blank" rel="noopener noreferrer nofollow">
                {children}
              </a>
            ) : (
              <a href={href}>{children}</a>
            ),
          // Inline code is split into its space-separated parts, so a table cell can keep
          // `--dry-run` together and wrap only at spaces (`.code-part` in globals.css).
          code: ({ className, children }) => {
            const parts = !className && typeof children === "string" ? codeParts(children) : null;
            if (!parts) return <code className={className}>{children}</code>;
            return (
              <code>
                {parts.map((part, i) =>
                  i % 2 === 1 || part === "" ? (
                    part
                  ) : (
                    <span key={i} className="code-part">
                      {part}
                    </span>
                  ),
                )}
              </code>
            );
          },
          img: ({ src, alt, width, height }) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={typeof src === "string" ? src : undefined}
              alt={alt ?? ""}
              width={width}
              height={height}
              loading="lazy"
            />
          ),
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
}
