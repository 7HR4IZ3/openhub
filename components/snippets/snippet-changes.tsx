"use client";

import { useAction, useQuery } from "convex/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { errorMessage } from "@/components/posts/composer";
import { CodeSnippet } from "@/components/posts/code-snippet";
import { PageHeader } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";
import { FileTextIcon } from "@radix-ui/react-icons";
import { ChangeIcon, SaveSnippetIcon } from "@/components/ui/action-icons";
import { changedRanges, CHECK_LABEL } from "@/lib/code-check";
import { composeSearch, formatChangeParam, readerBlobUrl, shortSha } from "@/lib/source";
import { timeAgo } from "@/lib/utils";

const lineSpan = (start: number, end: number) => (start === end ? `line ${start}` : `lines ${start}–${end}`);

/**
 * A saved snippet beside its lines on its branch now (F29): the saved copy
 * at its commit and the current one at the checked commit, both pinned.
 * From here the snippet can be saved again at the new commit, or the change
 * posted as a diff post.
 */
export function SnippetChanges({ snippetId }: { snippetId: Id<"snippets"> }) {
  const data = useQuery(api.codeChecks.get, { snippetId });
  const resave = useAction(api.codeChecks.resave);
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (data === undefined) {
    return (
      <>
        <PageHeader title="Changes" back="/snippets" />
        <div aria-hidden className="m-4 h-64 animate-pulse rounded-xl bg-sunken" />
      </>
    );
  }
  if (data === null) {
    return (
      <>
        <PageHeader title="Changes" back="/snippets" />
        <p className="px-4 py-10 text-center text-[15px] text-ink-2">That snippet isn&apos;t in your library.</p>
      </>
    );
  }

  const { source, check } = data;
  const current = check?.current ?? null;
  const status = check?.status ?? null;
  const canResave = (status === "changed" || status === "moved") && current !== null;
  const postHref =
    status === "changed" && check
      ? `/compose?${composeSearch({
          parts: [[]],
          change: formatChangeParam({
            owner: source.owner,
            repo: source.repo,
            base: source.commitSha,
            head: check.headSha,
          }),
          file: source.path,
        })}`
      : null;

  return (
    <>
      <PageHeader title="Changes" subtitle={`${source.owner}/${source.repo}`} back="/snippets" />
      <div className="border-b border-line px-4 py-3">
        <p className="truncate font-mono text-[13px] text-ink-2">{source.path}</p>
        <p className="mt-1 text-[14px] text-ink-2">
          {check === null ? (
            "Not checked yet. Snippets are compared with their branch once a day."
          ) : (
            <>
              <span className="font-semibold text-ink">{CHECK_LABEL[check.status]}</span> on{" "}
              <span className="font-mono text-[13px]">{check.branch || "the default branch"}</span> at{" "}
              <span className="font-mono text-[13px]">{shortSha(check.headSha)}</span>, checked{" "}
              {timeAgo(check.checkedAt)}
            </>
          )}
        </p>
      </div>

      <div className="grid gap-4 px-4 py-4 md:grid-cols-2">
        <section className="min-w-0">
          <h2 className="mb-2 flex items-baseline gap-2 text-[13px] text-ink-3">
            <span className="font-medium text-ink">Saved</span>
            <span className="font-mono">
              {shortSha(source.commitSha)} · {lineSpan(source.startLine, source.endLine)}
            </span>
          </h2>
          <CodeSnippet
            code={source.code}
            language={source.language}
            startLine={source.startLine}
            collapseAfter={40}
            className="rounded-xl border border-line"
          />
        </section>
        <section className="min-w-0">
          <h2 className="mb-2 flex items-baseline gap-2 text-[13px] text-ink-3">
            <span className="font-medium text-ink">Now</span>
            {check && current && (
              <span className="font-mono">
                {shortSha(check.headSha)} · {lineSpan(current.startLine, current.endLine)}
              </span>
            )}
          </h2>
          {current ? (
            <CodeSnippet
              code={current.code}
              language={source.language}
              startLine={current.startLine}
              selected={status === "changed" ? changedRanges(source.code, current) : null}
              collapseAfter={40}
              className="rounded-xl border border-line"
            />
          ) : (
            <p className="rounded-xl border border-dashed border-line px-4 py-8 text-center text-[14px] text-ink-2">
              {status === "deleted"
                ? "The file is no longer on this branch."
                : status === "unavailable"
                  ? "The repository is private or gone, so the code isn't checked any more. Your saved copy stays."
                  : status === "changed"
                    ? "These lines are no longer in the file."
                    : "The same as saved."}
            </p>
          )}
        </section>
      </div>

      {(canResave || postHref || (check && current)) && (
        <div className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-3">
          {canResave && (
            <Button
              size="sm"
              disabled={pending}
              onClick={async () => {
                setPending(true);
                setError(null);
                try {
                  await resave({ snippetId });
                  router.push("/snippets");
                } catch (e) {
                  setError(errorMessage(e));
                  setPending(false);
                }
              }}
            >
              <SaveSnippetIcon className="mr-1.5 size-4" /> Save at {shortSha(check!.headSha)}
            </Button>
          )}
          {postHref && (
            <Button asChild size="sm" variant="outline">
              <Link href={postHref}>
                <ChangeIcon className="mr-1.5 size-4" /> Post this change
              </Link>
            </Button>
          )}
          {check && current && (
            <Button asChild size="sm" variant="ghost">
              <Link
                href={readerBlobUrl(source.owner, source.repo, check.headSha, source.path, {
                  start: current.startLine,
                  end: current.endLine,
                })}
              >
                <FileTextIcon className="mr-1.5" /> Open in reader
              </Link>
            </Button>
          )}
          {error && (
            <p role="alert" className="w-full text-[13px] text-danger">
              {error}
            </p>
          )}
        </div>
      )}
    </>
  );
}
