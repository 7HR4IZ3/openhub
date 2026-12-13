import type { Metadata } from "next";
import { fetchQuery } from "convex/nextjs";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/shell/page-header";
import { Composer } from "@/components/posts/composer";
import { QuotedPost } from "@/components/posts/quoted-post";
import { SourceCard, type SourceRef } from "@/components/posts/source-card";
import type { QuotedPost as QuotedPostView } from "@/convex/model";
import { getContents, getRepo, GitHubError, resolveCommit } from "@/lib/github";
import {
  isSafeRepoPath,
  isValidRepoPart,
  languageFromPath,
  MAX_SNIPPET_LINES,
  parseGitHubBlobUrl,
  sliceLines,
} from "@/lib/source";

export const metadata: Metadata = { title: "Write" };

type Search = Partial<
  Record<"owner" | "repo" | "sha" | "ref" | "path" | "start" | "end" | "link" | "replyTo" | "quote", string>
>;

/** The post a code reply answers, from `?replyTo=`, if it exists and can be replied to. */
async function loadReplyTarget(id: string | undefined) {
  if (!id) return null;
  try {
    const post = await fetchQuery(api.posts.get, { postId: id });
    return post && !post.removed ? { id: post._id as Id<"posts">, login: post.author?.login ?? null } : null;
  } catch {
    return null;
  }
}

/**
 * The post being quoted, from `?quote=`, if it exists and can be quoted. Only
 * its id is sent back when publishing; the server checks it again.
 */
async function loadQuoteTarget(id: string | undefined): Promise<Extract<QuotedPostView, { available: true }> | null> {
  if (!id) return null;
  try {
    const post = await fetchQuery(api.posts.get, { postId: id });
    if (!post || post.removed || !post.author) return null;
    return {
      available: true,
      _id: post._id,
      createdAt: post.createdAt,
      body: post.body,
      sources: post.sources,
      author: post.author,
      isReply: post.isReply,
    };
  } catch {
    return null;
  }
}

const QUOTE_GONE = "The post you were quoting isn't available any more.";

function Header() {
  return (
    <PageHeader title="Write" back="/" />
  );
}

function Problem({ message, title = "Can't quote that code" }: { message: string; title?: string }) {
  return (
    <>
      <Header />
      <div className="px-6 py-14 text-center">
        <p className="font-serif text-xl">{title}</p>
        <p className="mx-auto mt-2 max-w-[44ch] text-sm text-ink-2">{message}</p>
        <Link href="/compose" className="mt-4 inline-block text-sm font-medium text-accent hover:underline">
          Start over
        </Link>
      </div>
    </>
  );
}

async function loadPreview(args: {
  owner: string;
  repo: string;
  path: string;
  start: number;
  end: number;
  sha?: string;
  ref?: string;
}): Promise<{ preview: SourceRef } | { error: string }> {
  try {
    const meta = await getRepo(args.owner, args.repo);
    const sha = await resolveCommit(args.owner, args.repo, args.sha ?? args.ref ?? meta.defaultBranch);
    const res = await getContents(args.owner, args.repo, sha, args.path);
    if (res.kind !== "file" || res.file.text === null) return { error: "That file can't be quoted." };
    const code = sliceLines(res.file.text, { start: args.start, end: args.end });
    if (code === null) return { error: "Those lines don't exist in this file." };
    return {
      preview: {
        owner: meta.owner,
        repo: meta.name,
        commitSha: sha,
        ref: args.ref ?? null,
        path: args.path,
        startLine: args.start,
        endLine: args.end,
        language: languageFromPath(args.path),
        code,
        license: meta.license,
      },
    };
  } catch (e) {
    return { error: e instanceof GitHubError ? e.message : "GitHub couldn't be reached. Try again." };
  }
}

export default async function ComposePage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;

  if (sp.link) {
    const link = parseGitHubBlobUrl(sp.link);
    if (!link) return <Problem message="That isn't a link to a file on GitHub. Open a file on GitHub, select lines, and copy the URL." />;
    if (!link.range) return <Problem message="Add a line range to the link, like #L10-L24, or open the file in the reader and select lines there." />;
    redirect(
      `/compose?${new URLSearchParams({
        owner: link.owner,
        repo: link.repo,
        ref: link.ref,
        path: link.path,
        start: String(link.range.start),
        end: String(link.range.end),
      })}`,
    );
  }

  if (!sp.owner || !sp.repo || !sp.path) {
    const quote = await loadQuoteTarget(sp.quote);
    if (sp.quote && !quote) return <Problem title="Can't quote that post" message={QUOTE_GONE} />;
    if (quote) {
      return (
        <>
          <Header />
          <div className="px-4 py-4">
            <Composer autoFocus quoteOfId={quote._id} attachment={<QuotedPost quoted={quote} />} />
          </div>
        </>
      );
    }
    return (
      <>
        <Header />
        <div className="border-b border-line px-4 py-4">
          <Composer autoFocus />
        </div>
        <section className="px-4 py-6">
          <h2 className="font-serif text-[19px] font-semibold tracking-tight">Talk about specific code</h2>
          <p className="mt-1 text-sm text-ink-2">
            Select lines in the reader and choose Discuss, or paste a GitHub link to a line range.
          </p>
          <form action="/compose" className="mt-3 flex gap-2">
            <label htmlFor="link" className="sr-only">
              GitHub link
            </label>
            <input
              id="link"
              name="link"
              type="url"
              required
              placeholder="https://github.com/owner/repo/blob/main/src/file.ts#L10-L24"
              className="h-10 min-w-0 flex-1 rounded-md border border-line bg-surface px-3 font-mono text-[16px] placeholder:text-ink-3 focus:border-line-strong focus:outline-none sm:text-[13px]"
            />
            <button type="submit" className="h-10 rounded-md border border-line-strong bg-surface px-4 text-sm font-medium hover:bg-sunken">
              Load
            </button>
          </form>
        </section>
      </>
    );
  }

  const { owner, repo, path } = sp;
  const start = Number(sp.start);
  const end = Number(sp.end ?? sp.start);
  if (!isValidRepoPart(owner) || !isValidRepoPart(repo) || !isSafeRepoPath(path)) {
    return <Problem message="That repository or file path isn't valid." />;
  }
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end < start) {
    return <Problem message="Choose a line range to discuss." />;
  }
  if (end - start + 1 > MAX_SNIPPET_LINES) {
    return <Problem message={`Select ${MAX_SNIPPET_LINES} lines or fewer.`} />;
  }

  const [loaded, replyTo, quote] = await Promise.all([
    loadPreview({ owner, repo, path, start, end, sha: sp.sha, ref: sp.ref }),
    loadReplyTarget(sp.replyTo),
    sp.replyTo ? null : loadQuoteTarget(sp.quote),
  ]);
  if ("error" in loaded) return <Problem message={loaded.error} />;
  if (sp.replyTo && !replyTo) return <Problem message="The post you were replying to isn't available any more." />;
  if (sp.quote && !sp.replyTo && !quote) return <Problem title="Can't quote that post" message={QUOTE_GONE} />;
  const preview = loaded.preview;

  return (
    <>
      <Header />
      <div className="px-4 py-4">
        {replyTo && (
          <p className="mb-3 text-[14px] text-ink-3">
            Replying to{" "}
            <Link href={`/posts/${replyTo.id}`} className="text-accent hover:underline">
              {replyTo.login ? `@${replyTo.login}` : "a post"}
            </Link>
          </p>
        )}
        <SourceCard source={preview} collapseAfter={30} />
        <p className="mt-2 text-[12px] text-ink-3">
          This excerpt is saved with your post exactly as it is at this commit, with a link back to the source.
        </p>
        <div className="mt-4">
          <Composer
            autoFocus
            replyToId={replyTo?.id ?? null}
            quoteOfId={quote?._id ?? null}
            attachment={quote ? <QuotedPost quoted={quote} /> : undefined}
            source={{
              owner: preview.owner,
              repo: preview.repo,
              commitSha: preview.commitSha,
              ref: preview.ref,
              path: preview.path,
              startLine: start,
              endLine: end,
            }}
          />
        </div>
      </div>
    </>
  );
}
