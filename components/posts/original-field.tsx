"use client";

import { Cross2Icon } from "@radix-ui/react-icons";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { CodeIcon, RepoIcon } from "@/components/ui/action-icons";
import {
  MAX_ORIGINAL_LINES,
  MAX_ORIGINAL_TITLE,
  normalizeOriginal,
  ORIGINAL_LABEL,
  ORIGINAL_LANGUAGES,
  originalProblem,
  type OriginalCode,
} from "@/lib/source";
import { cn } from "@/lib/utils";
import { CodeEditor } from "./code-editor";
import { CodeField } from "./code-field";
import type { SourceRef } from "./source-card";

/**
 * Write your own code (F30): an optional title, a language, and the code
 * editor. It is posted as typed and labelled "Not from a repository".
 */
export function OriginalField({
  initial,
  onAdd,
  onCancel,
  embedded = false,
}: {
  initial?: OriginalCode | null;
  onAdd: (original: OriginalCode) => void;
  onCancel: () => void;
  /** Inside the code chooser, which has its own frame. */
  embedded?: boolean;
}) {
  const id = useId();
  const [title, setTitle] = useState(initial?.title ?? "");
  const [language, setLanguage] = useState(initial?.language ?? "typescript");
  const [code, setCode] = useState(initial?.code ?? "");
  const draft = { title, language, code };
  const problem = code.trim() === "" ? null : originalProblem(draft);
  const lines = code === "" ? 0 : code.split("\n").length;

  return (
    <div className={cn(!embedded && "rounded-xl border border-line bg-surface p-3")}>
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={`${id}-title`} className="sr-only">
          Title
        </label>
        <input
          id={`${id}-title`}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={MAX_ORIGINAL_TITLE}
          placeholder="Title (optional)"
          className="h-9 min-w-0 flex-1 rounded-lg border border-line bg-bg px-3 text-[14px] outline-none placeholder:text-ink-3 focus:border-accent"
        />
        <label htmlFor={`${id}-lang`} className="sr-only">
          Language
        </label>
        <select
          id={`${id}-lang`}
          value={language}
          onChange={(e) => setLanguage(e.target.value)}
          className="h-9 rounded-lg border border-line bg-bg px-2 font-mono text-[13px] outline-none focus:border-accent"
        >
          {ORIGINAL_LANGUAGES.map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </select>
      </div>
      <CodeEditor
        value={code}
        original={null}
        language={language}
        startLine={1}
        path={null}
        label={ORIGINAL_LABEL}
        onChange={setCode}
      />
      <div className="mt-2 flex items-center gap-2">
        <p
          className={cn("min-w-0 flex-1 text-[12px]", problem ? "text-danger" : "text-ink-3")}
          role={problem ? "alert" : undefined}
        >
          {problem ?? `${lines} of ${MAX_ORIGINAL_LINES} lines · shown as your own code, not a repository's`}
        </p>
        {!embedded && (
          <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button
          type="button"
          size="sm"
          disabled={code.trim() === "" || problem !== null}
          onClick={() => onAdd(normalizeOriginal(draft))}
        >
          {initial ? "Done" : "Add"}
        </Button>
      </div>
    </div>
  );
}

/**
 * Adding code to a post: from a repository (the code field) or your own
 * (F30), switched by two tabs. `own` is offered only when the post has no
 * repository code yet, since a post has one or the other.
 */
export function CodeChooser({
  onAdd,
  onAddOriginal,
  onCancel,
  own,
  known,
  className,
}: {
  onAdd: (source: SourceRef) => void;
  onAddOriginal: (original: OriginalCode) => void;
  onCancel: () => void;
  /** Whether "Your own" is offered. */
  own: boolean;
  known?: { owner: string; repo: string }[];
  className?: string;
}) {
  const [tab, setTab] = useState<"repo" | "own">("repo");
  const tabClass = (on: boolean) =>
    cn(
      "flex h-8 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium transition-colors",
      on ? "bg-sunken text-ink" : "text-ink-3 hover:text-ink",
    );
  return (
    <div className={cn("rounded-xl border border-line bg-surface p-2", className)}>
      <div className="mb-2 flex items-center gap-1" role="tablist" aria-label="Where the code comes from">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "repo"}
          onClick={() => setTab("repo")}
          className={tabClass(tab === "repo")}
        >
          <RepoIcon className="size-4" /> Repository
        </button>
        {own && (
          <button
            type="button"
            role="tab"
            aria-selected={tab === "own"}
            onClick={() => setTab("own")}
            className={tabClass(tab === "own")}
          >
            <CodeIcon className="size-4" /> Your own
          </button>
        )}
        <button
          type="button"
          onClick={onCancel}
          aria-label="Close"
          className="ml-auto grid size-8 place-items-center rounded-full text-ink-3 hover:bg-sunken hover:text-ink"
        >
          <Cross2Icon />
        </button>
      </div>
      {tab === "repo" || !own ? (
        <CodeField known={known} onAdd={onAdd} onCancel={onCancel} embedded />
      ) : (
        <OriginalField onAdd={onAddOriginal} onCancel={onCancel} embedded />
      )}
    </div>
  );
}
