"use client";

import { FileTextIcon } from "@radix-ui/react-icons";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { QuotedPost as QuotedPostView } from "@/convex/model";
import type { PostSource } from "@/convex/schema";
import { Avatar } from "@/components/ui/avatar";
import { segmentsOf } from "@/lib/source";
import { cn, timeAgo } from "@/lib/utils";
import { CodeSnippet } from "./code-snippet";
import { PostBody } from "./post-body";
import { useHydrated } from "@/lib/use-hydrated";

/** Code in a quoted post shows this many lines; the rest is on the original. */
export const QUOTED_CODE_LINES = 6;

/**
 * The post a quote post quotes: a compact card that opens the original.
 * Only its first excerpt shows, cut to six lines.
 */
export function QuotedPost({ quoted, className }: { quoted: QuotedPostView; className?: string }) {
  const hydrated = useHydrated();
  const router = useRouter();
  if (!quoted.available) {
    return (
      <p className={cn("rounded-xl border border-line bg-sunken px-3 py-2.5 text-[14px] text-ink-2", className)}>
        This post is unavailable.
      </p>
    );
  }
  const href = `/posts/${quoted._id}`;
  const { author } = quoted;
  const source = quoted.sources[0];
  return (
    <div
      data-quoted
      className={cn(
        "cursor-pointer overflow-hidden rounded-xl border border-line transition-colors hover:bg-sunken/50",
        className,
      )}
      onClick={(e) => {
        // The card opens the original, not the post around it.
        e.stopPropagation();
        if ((e.target as HTMLElement).closest("a,button") || window.getSelection()?.toString()) return;
        router.push(href);
      }}
    >
      <div className="px-3 pt-2.5 pb-2.5">
        <header className="flex items-center gap-1.5 text-[14px] leading-5">
          <Avatar src={author.avatarUrl} name={author.login} size={20} />
          <span className="truncate font-semibold">{author.name ?? author.login}</span>
          <span className="truncate text-ink-3">@{author.login}</span>
          <span className="text-ink-3" aria-hidden>
            ·
          </span>
          <Link
            href={href}
            className="shrink-0 text-ink-3 hover:underline"
            title={hydrated ? new Date(quoted.createdAt).toLocaleString() : undefined}
          >
            <span className="sr-only">Quoted post, </span>
            <time dateTime={new Date(quoted.createdAt).toISOString()} suppressHydrationWarning>
              {timeAgo(quoted.createdAt)}
            </time>
          </Link>
        </header>
        {quoted.body && <PostBody text={quoted.body} className="mt-1 line-clamp-4 text-[16px]" />}
      </div>
      {source && <QuotedCode source={source} more={quoted.sources.length - 1} />}
    </div>
  );
}

function QuotedCode({ source, more }: { source: PostSource; more: number }) {
  // Several ranges: the first; the post itself shows them all.
  const first = segmentsOf(source)[0]!;
  const lines = first.code.split("\n");
  const cut = lines.length > QUOTED_CODE_LINES;
  const fileName = source.path.split("/").pop();
  return (
    <div className="border-t border-line bg-surface">
      <p className="flex items-center gap-2 truncate px-3 pt-2 text-[12px] text-ink-3">
        <FileTextIcon className="shrink-0" aria-hidden />
        <span className="truncate">
          {source.owner}/{source.repo} · <span className="text-ink-2">{fileName}</span>
        </span>
        {more > 0 && (
          <span
            className="ml-auto shrink-0 rounded-full border border-line px-1.5 font-mono text-[11px] text-ink-2"
            title={`${more} more ${more === 1 ? "excerpt" : "excerpts"}`}
          >
            +{more}
          </span>
        )}
      </p>
      <div className="relative">
        <CodeSnippet
          code={cut ? lines.slice(0, QUOTED_CODE_LINES).join("\n") : first.code}
          language={source.language}
          startLine={first.start}
        />
        {cut && (
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-surface to-transparent"
          />
        )}
      </div>
    </div>
  );
}
