"use client";

import Link from "next/link";
import { useState } from "react";
import { CodeSnippet } from "@/components/posts/code-snippet";
import { ChevronDownIcon } from "@/components/ui/action-icons";
import { isFullSha, readerBlobUrl } from "@/lib/source";
import type { StepExcerpt, StepLink } from "@/lib/tours";
import { cn } from "@/lib/utils";

/** A file step's coordinates: where its lines are, pinned to a commit. */
export type StepCoords = {
  owner: string;
  repo: string;
  commitSha: string;
  path: string;
  startLine: number | null;
  endLine: number | null;
};

type Lines = StepExcerpt & { language: string; commitSha: string };

// Steps already loaded in this tab, by their coordinates.
const loaded = new Map<string, Promise<Lines>>();

/** The address of a step's lines on this site's `lines` route. */
export function stepLinesUrl(s: StepCoords): string {
  const q = new URLSearchParams({ path: s.path, sha: s.commitSha });
  if (s.startLine !== null && s.endLine !== null) {
    q.set("start", String(s.startLine));
    q.set("end", String(s.endLine));
  }
  return `/api/repos/${encodeURIComponent(s.owner)}/${encodeURIComponent(s.repo)}/lines?${q}`;
}

/** The address of a pasted link's lines: a branch or tag is resolved by the server to its head now. */
export function linkLinesUrl(l: StepLink): string {
  const q = new URLSearchParams({ path: l.path });
  q.set(isFullSha(l.ref) ? "sha" : "ref", l.ref);
  if (l.range) {
    q.set("start", String(l.range.start));
    q.set("end", String(l.range.end));
  }
  return `/api/repos/${encodeURIComponent(l.owner)}/${encodeURIComponent(l.repo)}/lines?${q}`;
}

/** Loads a step's lines once per tab; a failure is forgotten so the next try asks again. */
export function loadStepLines(s: StepCoords): Promise<Lines> {
  return loadLines(stepLinesUrl(s));
}

/** Loads the lines of a link pasted into "Add a step", before it is added. */
export function loadLinkLines(l: StepLink): Promise<Lines> {
  return loadLines(linkLinesUrl(l));
}

function loadLines(key: string): Promise<Lines> {
  let p = loaded.get(key);
  if (!p) {
    p = fetch(key).then(async (res) => {
      const body = (await res.json().catch(() => ({}))) as Lines & { error?: string };
      if (!res.ok) throw new Error(body.error ?? "Couldn't load these lines.");
      return body;
    });
    p.catch(() => loaded.delete(key));
    loaded.set(key, p);
  }
  return p;
}

/**
 * A file step's lines, folded until asked for. The first unfold fetches them
 * from the server at the step's commit; folding keeps them for the next time.
 */
export function useStepCode(step: StepCoords) {
  const [open, setOpen] = useState(false);
  const [lines, setLines] = useState<Lines | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  function load() {
    setLoading(true);
    setError(null);
    loadStepLines(step)
      .then(setLines)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Couldn't load these lines."))
      .finally(() => setLoading(false));
  }

  function toggle() {
    const next = !open;
    setOpen(next);
    if (next && !lines && !loading) load();
  }

  return { open, toggle, lines, error, loading, retry: load };
}

/** The toggle at the end of a step's card: a chevron that turns when the code is open. */
export function StepCodeToggle({ open, onClick, controls }: { open: boolean; onClick: () => void; controls: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={open}
      aria-controls={controls}
      aria-label={open ? "Hide code" : "Show code"}
      title={open ? "Hide code" : "Show code"}
      className="grid size-9 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-sunken hover:text-ink"
    >
      <ChevronDownIcon className={cn("size-[18px] transition-transform", open && "rotate-180")} />
    </button>
  );
}

/** The unfolded lines, or their loading and failed states. */
export function StepCodeBody({
  id,
  step,
  state,
}: {
  id: string;
  step: StepCoords;
  state: Pick<ReturnType<typeof useStepCode>, "lines" | "error" | "loading" | "retry">;
}) {
  const { lines, error, loading, retry } = state;
  const reader = readerBlobUrl(
    step.owner,
    step.repo,
    step.commitSha,
    step.path,
    step.startLine !== null && step.endLine !== null ? { start: step.startLine, end: step.endLine } : null,
  );
  return (
    <div id={id} className="border-t border-line" aria-busy={loading}>
      {lines ? (
        <>
          <CodeSnippet code={lines.code} language={lines.language} startLine={lines.start} collapseAfter={40} />
          {lines.more > 0 && (
            <Link
              href={reader}
              className="flex h-9 items-center gap-2 border-t border-dashed border-line px-3 text-[13px] font-medium text-accent hover:bg-sunken"
            >
              <span>Open in the reader</span>
              <span className="ml-auto font-mono text-[12px] font-normal text-ink-3 tabular-nums">
                {lines.more} more {lines.more === 1 ? "line" : "lines"}
              </span>
            </Link>
          )}
        </>
      ) : error ? (
        <div role="alert" className="flex items-center gap-3 px-3 py-3 text-[13px]">
          <span className="text-ink-2">{error}</span>
          <button
            type="button"
            onClick={retry}
            className="ml-auto shrink-0 rounded-md px-2 py-1 font-medium text-accent hover:bg-accent-soft"
          >
            Try again
          </button>
        </div>
      ) : (
        <div className="space-y-2 px-3 py-3" aria-label="Loading the lines">
          {[70, 52, 84, 40].map((w) => (
            <div key={w} className="h-3 animate-pulse rounded bg-sunken" style={{ width: `${w}%` }} />
          ))}
        </div>
      )}
    </div>
  );
}
