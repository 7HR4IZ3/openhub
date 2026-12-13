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
import { Cross2Icon } from "@radix-ui/react-icons";
import {
  composeSearch,
  formatSourceParam,
  languageFromPath,
  MAX_POST_LINES,
  MAX_POST_SOURCES,
  MAX_SNIPPET_LINES,
  parseGitHubBlobUrl,
  parseSourceParam,
  sliceLines,
  type SourceParam,
} from "@/lib/source";

export const metadata: Metadata = { title: "Write" };

type Search = Record<string, string | string[] | undefined>;

function one(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function many(value: string | string[] | undefined): string[] {
  return value === undefined ? [] : Array.isArray(value) ? value : [value];
}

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

function Problem({
  message,
  title = "Can't quote that code",
  back,
}: {
  message: string;
  title?: string;
  /** Where "Go back" leads: the draft without what failed. */
  back?: string;
}) {
  return (
    <>
      <Header />
      <div className="px-6 py-14 text-center">
        <p className="font-serif text-xl">{title}</p>
        <p className="mx-auto mt-2 max-w-[44ch] text-sm text-ink-2">{message}</p>
        <Link
          href={back ?? "/compose"}
          className="mt-4 inline-block text-sm font-medium text-accent hover:underline"
        >
          {back ? "Go back" : "Start over"}
        </Link>
      </div>
    </>
  );
}

/**
 * Fetches a preview of the lines, pinning a branch or tag to its commit. The
 * preview is for display only: publishing sends the coordinates, and the
 * Convex action fetches the code again.
 */
async function loadPreview(args: SourceParam): Promise<{ preview: SourceRef } | { error: string }> {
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

function toParam(p: SourceRef): SourceParam {
  return { owner: p.owner, repo: p.repo, sha: p.commitSha, ref: p.ref, path: p.path, start: p.startLine, end: p.endLine };
}

export default async function ComposePage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const raw = many(sp.s);
  const replyToParam = one(sp.replyTo) ?? null;
  const quoteParam = replyToParam ? null : (one(sp.quote) ?? null);
  const href = (s: string[]) => {
    const q = new URLSearchParams();
    for (const v of s) q.append("s", v);
    if (replyToParam) q.set("replyTo", replyToParam);
    if (quoteParam) q.set("quote", quoteParam);
    return `/compose?${q}`;
  };

  // v2 links carry a single range as separate parameters.
  const legacy = { owner: one(sp.owner), repo: one(sp.repo), path: one(sp.path) };
  if (legacy.owner && legacy.repo && legacy.path) {
    const start = Number(one(sp.start));
    redirect(
      href([
        ...raw,
        [legacy.owner, legacy.repo, one(sp.sha) ?? "", one(sp.ref) ?? "", legacy.path, start, Number(one(sp.end) ?? start)].join(
          "|",
        ),
      ]),
    );
  }

  const linkParam = one(sp.link);
  if (linkParam) {
    const link = parseGitHubBlobUrl(linkParam);
    const back = raw.length > 0 ? href(raw) : undefined;
    if (!link) {
      return (
        <Problem
          back={back}
          message="That isn't a link to a file on GitHub. Open a file on GitHub, select lines, and copy the URL."
        />
      );
    }
    if (!link.range) {
      return (
        <Problem
          back={back}
          message="Add a line range to the link, like #L10-L24, or open the file in the reader and select lines there."
        />
      );
    }
    redirect(
      href([
        ...raw,
        formatSourceParam({
          owner: link.owner,
          repo: link.repo,
          sha: null,
          ref: link.ref,
          path: link.path,
          start: link.range.start,
          end: link.range.end,
        }),
      ]),
    );
  }

  const without = (i: number) => href(raw.filter((_, j) => j !== i));
  const parsed = raw.map(parseSourceParam);
  const bad = parsed.findIndex((p) => p === null);
  if (bad !== -1) {
    return (
      <Problem
        back={without(bad)}
        message={`That isn't a valid line range. Choose ${MAX_SNIPPET_LINES} lines or fewer in a public repository.`}
      />
    );
  }
  if (raw.length > MAX_POST_SOURCES) {
    return <Problem back={without(raw.length - 1)} message={`A post can quote at most ${MAX_POST_SOURCES} pieces of code.`} />;
  }
  const params = parsed as SourceParam[];
  const lineCount = params.reduce((n, p) => n + p.end - p.start + 1, 0);
  if (lineCount > MAX_POST_LINES) {
    return (
      <Problem back={without(raw.length - 1)} message={`A post can quote at most ${MAX_POST_LINES} lines in total.`} />
    );
  }

  const [loaded, replyTo, quote] = await Promise.all([
    Promise.all(params.map(loadPreview)),
    loadReplyTarget(replyToParam ?? undefined),
    loadQuoteTarget(quoteParam ?? undefined),
  ]);
  const failed = loaded.findIndex((l) => "error" in l);
  if (failed !== -1) {
    return <Problem back={without(failed)} message={(loaded[failed] as { error: string }).error} />;
  }
  if (replyToParam && !replyTo) return <Problem message="The post you were replying to isn't available any more." />;
  if (quoteParam && !quote) return <Problem title="Can't quote that post" message={QUOTE_GONE} />;
  const previews = loaded.map((l) => (l as { preview: SourceRef }).preview);
  const pinned = previews.map(toParam);
  const draftSearch = composeSearch({ sources: pinned, replyTo: replyTo?.id ?? null, quote: quote?._id ?? null });
  const removeHref = (i: number) =>
    `/compose?${composeSearch({
      sources: pinned.filter((_, j) => j !== i),
      replyTo: replyTo?.id ?? null,
      quote: quote?._id ?? null,
    })}`;

  return (
    <>
      <Header />
      <div className={previews.length === 0 && !quote && !replyTo ? "border-b border-line px-4 py-4" : "px-4 py-4"}>
        {replyTo && (
          <p className="mb-3 text-[14px] text-ink-3">
            Replying to{" "}
            <Link href={`/posts/${replyTo.id}`} className="text-accent hover:underline">
              {replyTo.login ? `@${replyTo.login}` : "a post"}
            </Link>
          </p>
        )}
        {previews.length > 0 && (
          <>
            <ul className="space-y-3">
              {previews.map((preview, i) => (
                <li key={`${raw[i]}-${i}`} className="relative">
                  <SourceCard source={preview} collapseAfter={previews.length > 1 ? 12 : 30} />
                  <Link
                    href={removeHref(i)}
                    replace
                    scroll={false}
                    aria-label={`Remove ${preview.path.split("/").pop()}`}
                    title="Remove"
                    className="absolute -top-2 -right-2 grid size-7 place-items-center rounded-full border border-line-strong bg-surface text-ink-2 shadow-sm hover:text-ink"
                  >
                    <Cross2Icon />
                  </Link>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-[12px] text-ink-3">
              {previews.length === 1 ? "This excerpt is" : "These excerpts are"} saved with your post exactly as{" "}
              {previews.length === 1 ? "it is" : "they are"} at this commit, with a link back to the source.
            </p>
          </>
        )}
        <div className={previews.length > 0 ? "mt-4" : undefined}>
          <Composer
            autoFocus
            replyToId={replyTo?.id ?? null}
            quoteOfId={quote?._id ?? null}
            attachment={quote ? <QuotedPost quoted={quote} /> : undefined}
            sources={previews.map((p) => ({
              owner: p.owner,
              repo: p.repo,
              commitSha: p.commitSha,
              ref: p.ref,
              path: p.path,
              startLine: p.startLine,
              endLine: p.endLine,
            }))}
            draft={{ search: draftSearch, canAddCode: previews.length < MAX_POST_SOURCES }}
          />
        </div>
      </div>
      {previews.length === 0 && !quote && !replyTo && (
        <section className="px-4 py-6">
          <h2 className="font-serif text-[19px] font-semibold tracking-tight">Talk about specific code</h2>
          <p className="mt-1 text-sm text-ink-2">
            Select lines in the reader and choose Discuss, or paste a GitHub link to a line range.
          </p>
          <LinkForm />
        </section>
      )}
    </>
  );
}

function LinkForm() {
  return (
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
      <button
        type="submit"
        className="h-10 rounded-md border border-line-strong bg-surface px-4 text-sm font-medium hover:bg-sunken"
      >
        Load
      </button>
    </form>
  );
}
