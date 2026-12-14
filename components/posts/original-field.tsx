"use client";

import { Cross2Icon, UploadIcon } from "@radix-ui/react-icons";
import { useAction } from "convex/react";
import { useId, useRef, useState } from "react";
import { api } from "@/convex/_generated/api";
import { Button } from "@/components/ui/button";
import { CodeIcon, LinkIcon, RepoIcon } from "@/components/ui/action-icons";
import {
  MAX_ORIGINAL_FILE_BYTES,
  MAX_ORIGINAL_LINES,
  MAX_ORIGINAL_TITLE,
  normalizeOriginal,
  ORIGINAL_LABEL,
  ORIGINAL_LANGUAGES,
  originalFromFile,
  originalProblem,
  type OriginalCode,
} from "@/lib/source";
import { cn } from "@/lib/utils";
import { errorMessage } from "./composer";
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
  const [fileError, setFileError] = useState<string | null>(null);
  const [dropping, setDropping] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const importGist = useAction(api.gists.importGist);
  const [gistOpen, setGistOpen] = useState(false);
  const [gistLink, setGistLink] = useState("");
  const [gistBusy, setGistBusy] = useState(false);
  const draft = { title, language, code };
  const problem = fileError ?? (code.trim() === "" ? null : originalProblem(draft));
  const lines = code === "" ? 0 : code.split("\n").length;

  /** Fills the field from a file read in the browser; the server checks it like typed code. */
  async function load(file: File | undefined) {
    if (!file) return;
    if (file.size > MAX_ORIGINAL_FILE_BYTES) {
      setFileError("That file is too large. Your own code can be at most 200 lines.");
      return;
    }
    let text: string;
    try {
      text = await file.text();
    } catch {
      setFileError("That file couldn't be read.");
      return;
    }
    const read = originalFromFile(file.name, text);
    if ("error" in read) {
      setFileError(read.error);
      return;
    }
    setFileError(null);
    // A title already typed stays.
    if (title.trim() === "") setTitle(read.title ?? "");
    setLanguage(read.language);
    setCode(read.code);
  }

  /** Fills the field from one of your own public gists (F55), read by the server. */
  async function fromGist() {
    if (gistBusy || gistLink.trim() === "") return;
    setGistBusy(true);
    try {
      const read = await importGist({ link: gistLink });
      setFileError(null);
      if (title.trim() === "") setTitle(read.title ?? "");
      setLanguage(read.language);
      setCode(read.code);
      setGistOpen(false);
      setGistLink("");
    } catch (e) {
      setFileError(errorMessage(e));
    } finally {
      setGistBusy(false);
    }
  }

  return (
    <div
      className={cn(
        !embedded && "rounded-xl border border-line bg-surface p-3",
        dropping && "rounded-xl outline-2 outline-offset-2 outline-accent outline-dashed",
      )}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDropping(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropping(false);
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        setDropping(false);
        void load(e.dataTransfer.files[0]);
      }}
    >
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
        <input
          ref={fileRef}
          type="file"
          className="hidden"
          tabIndex={-1}
          aria-hidden
          onChange={(e) => {
            void load(e.target.files?.[0]);
            // Choosing the same file again still loads it.
            e.target.value = "";
          }}
        />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          aria-label="Upload a file"
          title="Upload a file, or drop one here"
          className="grid size-9 shrink-0 place-items-center rounded-lg border border-line bg-bg text-ink-2 hover:bg-sunken hover:text-ink"
        >
          <UploadIcon />
        </button>
        <button
          type="button"
          onClick={() => setGistOpen((o) => !o)}
          aria-label="Import one of your gists"
          aria-expanded={gistOpen}
          title="Import one of your public gists"
          className={cn(
            "grid size-9 shrink-0 place-items-center rounded-lg border border-line bg-bg text-ink-2 hover:bg-sunken hover:text-ink",
            gistOpen && "border-accent text-accent",
          )}
        >
          <LinkIcon className="size-4" />
        </button>
      </div>
      {gistOpen && (
        // Not a form: this field sits inside the composer's.
        <div className="mt-2 flex items-center gap-2">
          <label htmlFor={`${id}-gist`} className="sr-only">
            Gist link
          </label>
          <input
            id={`${id}-gist`}
            value={gistLink}
            onChange={(e) => setGistLink(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              void fromGist();
            }}
            placeholder="gist.github.com/you/…"
            inputMode="url"
            autoComplete="off"
            autoFocus
            className="h-9 min-w-0 flex-1 rounded-lg border border-line bg-bg px-3 font-mono text-[13px] outline-none placeholder:text-ink-3 focus:border-accent max-sm:text-[16px]"
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void fromGist()}
            disabled={gistBusy || gistLink.trim() === ""}
          >
            {gistBusy ? "Importing…" : "Import"}
          </Button>
        </div>
      )}
      <CodeEditor
        value={code}
        original={null}
        language={language}
        startLine={1}
        path={null}
        label={ORIGINAL_LABEL}
        onChange={(next) => {
          setFileError(null);
          setCode(next);
        }}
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
