import type { FunctionReturnType } from "convex/server";
import type { api } from "@/convex/_generated/api";
import { CodeViewer } from "@/components/reader/code-viewer";
import { PostCard } from "@/components/posts/post-card";
import { SourceCard } from "@/components/posts/source-card";
import { getContents, getRepo, GitHubError } from "@/lib/github";
import { highlightFile } from "@/lib/highlight";
import { outlineSymbols } from "@/lib/outline";
import { githubBlobUrl, languageFromPath, splitLines } from "@/lib/source";
import { stepLabel, tourStepUrl } from "@/lib/tours";
import { TourArrival, TourBar, TourKeys, TourPanel, TourSheet, type TourInfo, type TourNav } from "./tour-chrome";

export type TourStepData = NonNullable<FunctionReturnType<typeof api.tours.step>>;
type FileStep = Extract<TourStepData["item"]["entry"], { kind: "file" }>["step"];

/**
 * One step of a tour (F38): the bar, the step itself (a file in the
 * reader's code view with its lines selected, a snippet or a post), and its
 * note, beside it from 1024px and in a sheet below that. A server component.
 */
export function TourStep({ step, n }: { step: TourStepData; n: number }) {
  const { tour, count, item, outline } = step;
  const at = (k: number) => tourStepUrl(tour.owner.login, tour.slug, k);
  const nav: TourNav = {
    home: `/u/${tour.owner.login}/c/${tour.slug}`,
    prev: n > 1 ? at(n - 1) : null,
    next: n < count ? at(n + 1) : null,
    n,
    count,
  };
  const info: TourInfo = { id: tour._id, login: tour.owner.login, slug: tour.slug, outline };
  const entry = item.entry;
  const label =
    entry.kind === "file"
      ? stepLabel(entry.step)
      : entry.kind === "snippet"
        ? stepLabel({ path: entry.source.path, startLine: entry.source.startLine, endLine: entry.source.endLine })
        : null;
  // "Show the lines" brings a file step's range back into view.
  const lines = entry.kind === "file" ? entry.step.startLine : null;

  return (
    <div>
      <TourBar title={tour.title} nav={nav} tour={info} />
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_360px]">
        {/* Room under the content for the phone sheet. */}
        <div data-tour-step className="min-w-0 pb-[calc(var(--bottom-sheet,0px)+1rem)] lg:pb-0">
          {entry.kind === "file" ? (
            <FileStepView step={entry.step} key={n} />
          ) : entry.kind === "snippet" ? (
            <div className="px-4 py-5 md:px-6">
              <SourceCard source={entry.source} collapseAfter={400} />
            </div>
          ) : entry.kind === "post" ? (
            <div className="[&>article]:border-b-0">
              <PostCard post={entry.post} />
            </div>
          ) : (
            <p className="mx-4 my-8 rounded-md bg-sunken px-3 py-2.5 text-[14px] text-ink-2">
              This step is unavailable.
            </p>
          )}
        </div>
        <aside aria-label="Note" className="hidden border-l border-line lg:block">
          <div className="sticky top-[3.75rem]">
            <TourPanel label={label} note={item.note} nav={nav} lines={lines} />
          </div>
        </aside>
      </div>
      <TourSheet label={label} note={item.note} nav={nav} lines={lines} />
      <TourKeys prev={nav.prev} next={nav.next} />
      {lines !== null && <TourArrival key={n} />}
    </div>
  );
}

/** A file step in the reader's code view, with its lines selected. Fetched at its pinned commit. */
async function FileStepView({ step }: { step: FileStep }) {
  const github = githubBlobUrl(step.owner, step.repo, step.commitSha, step.path);
  let text: string | null = null;
  let size = 0;
  try {
    // getRepo refuses a repository that has gone private since the step was added.
    await getRepo(step.owner, step.repo);
    const res = await getContents(step.owner, step.repo, step.commitSha, step.path);
    if (res.kind === "file") {
      text = res.file.text;
      size = res.file.size;
    }
  } catch (e) {
    if (!(e instanceof GitHubError)) throw e;
  }
  if (text === null) {
    return (
      <div className="px-6 py-16 text-center">
        <p className="font-serif text-xl">This file can&apos;t be shown here</p>
        <p className="mx-auto mt-2 max-w-[44ch] text-sm text-ink-2">
          The repository may be private now, or GitHub didn&apos;t answer.
        </p>
        <a
          href={github}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-4 inline-block text-sm font-medium text-accent hover:underline"
        >
          Try it on GitHub
        </a>
      </div>
    );
  }
  const language = languageFromPath(step.path);
  const lineCount = splitLines(text).length;
  const range =
    step.startLine !== null && step.endLine !== null ? [{ start: step.startLine, end: step.endLine }] : null;
  return (
    <CodeViewer
      html={await highlightFile(text, language)}
      lineCount={lineCount}
      symbols={outlineSymbols(text, language)}
      owner={step.owner}
      repo={step.repo}
      sha={step.commitSha}
      refName={step.commitSha}
      path={step.path}
      size={size}
      language={language === "text" ? null : language}
      initialRanges={range}
    />
  );
}
