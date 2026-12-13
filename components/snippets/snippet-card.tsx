"use client";

import * as Menu from "@radix-ui/react-dropdown-menu";
import { Cross2Icon, DotsHorizontalIcon, Pencil1Icon, TrashIcon } from "@radix-ui/react-icons";
import { useAction, useMutation } from "convex/react";
import Link from "next/link";
import { useRef, useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Credit, SnippetView } from "@/convex/snippets";
import { autoGrow, errorMessage, Remaining } from "@/components/posts/composer";
import { PostBody } from "@/components/posts/post-body";
import { SourceCard } from "@/components/posts/source-card";
import { useAddToCollection } from "@/components/collections/add-to-collection";
import { CheckIcon, ForkIcon, ShareIcon } from "@/components/ui/action-icons";
import { Button } from "@/components/ui/button";
import { MENU_CONTENT, MENU_ITEM } from "@/components/ui/menu";
import { composeSearch, MAX_SNIPPET_NOTE } from "@/lib/source";
import { cn, timeAgo } from "@/lib/utils";

/** One saved snippet: its credit, the code, and the private note. */
export function SnippetCard({ snippet }: { snippet: SnippetView }) {
  const [editing, setEditing] = useState<"note" | "lines" | null>(null);
  const s = snippet.source;
  return (
    <article className="border-b border-line px-4 py-4">
      <div className="mb-2 flex min-h-8 items-center gap-1.5 text-[13px] text-ink-3">
        {snippet.credit && (
          <>
            <CreditLine credit={snippet.credit} />
            <span aria-hidden>·</span>
          </>
        )}
        <time dateTime={new Date(snippet._creationTime).toISOString()} className="shrink-0">
          {timeAgo(snippet._creationTime)}
        </time>
        <SnippetMenu snippet={snippet} onEdit={setEditing} />
      </div>
      {editing === "lines" ? (
        <LinesEditor snippet={snippet} onDone={() => setEditing(null)} />
      ) : (
        <SourceCard source={s} />
      )}
      {editing === "note" ? (
        <NoteEditor snippet={snippet} onDone={() => setEditing(null)} />
      ) : snippet.note ? (
        <button
          type="button"
          onClick={() => setEditing("note")}
          title="Edit note"
          className="mt-3 block w-full cursor-text rounded-md text-left hover:bg-sunken/60"
        >
          <PostBody text={snippet.note} className="text-[16px]" />
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setEditing("note")}
          className="mt-2 flex items-center gap-1.5 rounded-md py-1 text-[13px] text-ink-3 hover:text-ink"
        >
          <Pencil1Icon /> Add a note
        </button>
      )}
    </article>
  );
}

/** Where a forked snippet came from: "from @x", linking to the post or collection. */
export function CreditLine({ credit }: { credit: Credit }) {
  const text =
    credit.kind === "post" || credit.kind === "collection"
      ? `from @${credit.login}`
      : credit.from === "post"
        ? "from a deleted post"
        : "from a collection that's gone";
  const href =
    credit.kind === "post"
      ? `/posts/${credit.postId}`
      : credit.kind === "collection"
        ? `/u/${credit.login}/c/${credit.slug}`
        : null;
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <ForkIcon className="size-[15px] shrink-0" />
      {href ? (
        <Link
          href={href}
          title={credit.kind === "collection" ? credit.title : undefined}
          className="truncate hover:text-ink hover:underline"
        >
          {text}
        </Link>
      ) : (
        <span className="truncate">{text}</span>
      )}
    </span>
  );
}

function SnippetMenu({ snippet, onEdit }: { snippet: SnippetView; onEdit: (what: "note" | "lines") => void }) {
  const remove = useMutation(api.snippets.remove);
  // Keeps the menu from taking focus back from the dialog as it closes.
  const toDialog = useRef(false);
  const collections = useAddToCollection({ kind: "snippet", id: snippet._id }, () => {
    toDialog.current = true;
  });
  const s = snippet.source;
  const share = `/compose?${composeSearch({
    parts: [
      [
        {
          owner: s.owner,
          repo: s.repo,
          sha: s.commitSha,
          ref: s.ref,
          path: s.path,
          start: s.startLine,
          end: s.endLine,
        },
      ],
    ],
  })}`;
  return (
    <>
      <Menu.Root>
        <Menu.Trigger
          aria-label="Snippet options"
          className="ml-auto shrink-0 rounded-full p-1.5 text-ink-3 hover:bg-sunken hover:text-ink"
        >
          <DotsHorizontalIcon />
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Content
            align="end"
            sideOffset={4}
            className={MENU_CONTENT}
            onCloseAutoFocus={(e) => {
              if (toDialog.current) e.preventDefault();
              toDialog.current = false;
            }}
          >
            <Menu.Item asChild className={MENU_ITEM}>
              <Link href={share}>
                <ShareIcon className="size-[15px]" /> Share in a post
              </Link>
            </Menu.Item>
            <Menu.Item onSelect={() => onEdit("lines")} className={MENU_ITEM}>
              <Pencil1Icon /> Edit lines
            </Menu.Item>
            <Menu.Item onSelect={() => onEdit("note")} className={MENU_ITEM}>
              <Pencil1Icon /> Edit note
            </Menu.Item>
            {collections.submenu}
            <Menu.Item
              onSelect={async () => {
                if (!window.confirm("Delete this snippet? It also leaves any collection it's in.")) return;
                await remove({ snippetId: snippet._id });
              }}
              className={cn(MENU_ITEM, "text-danger")}
            >
              <TrashIcon /> Delete snippet
            </Menu.Item>
          </Menu.Content>
        </Menu.Portal>
      </Menu.Root>
      {collections.dialog}
    </>
  );
}

function NoteEditor({ snippet, onDone }: { snippet: SnippetView; onDone: () => void }) {
  const setNote = useMutation(api.snippets.setNote);
  const [text, setText] = useState(snippet.note ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="mt-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          await setNote({ snippetId: snippet._id, note: text.trim() || null });
          onDone();
        } catch (err) {
          setError(errorMessage(err));
          setBusy(false);
        }
      }}
    >
      <textarea
        value={text}
        autoFocus
        rows={3}
        aria-label="Note"
        placeholder="Why did you save this? Only you can see it."
        ref={(el) => {
          if (el) autoGrow(el);
        }}
        onChange={(e) => {
          setText(e.target.value);
          autoGrow(e.target);
        }}
        className="block w-full resize-none rounded-md border border-line bg-bg px-3 py-2 font-serif text-[17px] leading-relaxed placeholder:text-ink-3 focus:border-line-strong focus:outline-none"
      />
      {error && (
        <p role="alert" className="mt-2 text-[13px] text-danger">
          {error}
        </p>
      )}
      <div className="mt-2 flex items-center justify-end gap-2">
        <Remaining length={text.length} max={MAX_SNIPPET_NOTE} />
        <EditActions onCancel={onDone} disabled={busy || text.length > MAX_SNIPPET_NOTE} />
      </div>
    </form>
  );
}

/** Widen or narrow the lines; the server fetches them again at the same commit. */
function LinesEditor({ snippet, onDone }: { snippet: SnippetView; onDone: () => void }) {
  const reslice = useAction(api.snippets.reslice);
  const [start, setStart] = useState(String(snippet.source.startLine));
  const [end, setEnd] = useState(String(snippet.source.endLine));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input =
    "h-8 w-20 rounded-md border border-line bg-bg px-2 font-mono text-[16px] tabular-nums focus:border-line-strong focus:outline-none sm:text-[13px]";
  const valid = Number(start) >= 1 && Number(end) >= Number(start);
  return (
    <form
      className="rounded-lg border border-line bg-sunken/40 p-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!valid) return;
        setBusy(true);
        setError(null);
        try {
          await reslice({ snippetId: snippet._id, startLine: Number(start), endLine: Number(end) });
          onDone();
        } catch (err) {
          setError(errorMessage(err));
          setBusy(false);
        }
      }}
    >
      <p className="truncate font-mono text-[12px] text-ink-3">
        {snippet.source.owner}/{snippet.source.repo} · {snippet.source.path}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-[13px] text-ink-2">
          Lines
          <input
            type="number"
            min={1}
            inputMode="numeric"
            value={start}
            onChange={(e) => setStart(e.target.value)}
            aria-label="First line"
            className={input}
            autoFocus
          />
        </label>
        <span className="text-ink-3">–</span>
        <input
          type="number"
          min={1}
          inputMode="numeric"
          value={end}
          onChange={(e) => setEnd(e.target.value)}
          aria-label="Last line"
          className={input}
        />
        <div className="ml-auto">
          <EditActions onCancel={onDone} disabled={busy || !valid} />
        </div>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-[13px] text-danger">
          {error}
        </p>
      )}
    </form>
  );
}

/** Cancel and save for an inline editor: an × and a solid check. */
function EditActions({ onCancel, disabled }: { onCancel: () => void; disabled: boolean }) {
  return (
    <span className="flex items-center gap-1">
      <Button
        type="button"
        size="icon"
        variant="ghost"
        className="size-8"
        onClick={onCancel}
        aria-label="Cancel"
        title="Cancel"
      >
        <Cross2Icon />
      </Button>
      <Button type="submit" size="icon" className="size-8" disabled={disabled} aria-label="Save" title="Save">
        <CheckIcon className="size-4" active />
      </Button>
    </span>
  );
}
