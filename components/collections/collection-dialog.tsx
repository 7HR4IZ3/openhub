"use client";

import { useMutation } from "convex/react";
import { useEffect, useRef, useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { autoGrow, errorMessage, Remaining } from "@/components/posts/composer";
import { Button } from "@/components/ui/button";
import { MAX_COLLECTION_DESCRIPTION, MAX_COLLECTION_TITLE } from "@/lib/source";
import { useMentionPicker } from "@/components/posts/mention-picker";

export type CollectionFields = {
  _id: Id<"collections">;
  title: string;
  description: string | null;
  visibility: "private" | "public";
  isTour?: boolean;
};

/**
 * Makes or edits a collection: title, description and whether it's public.
 * A native modal dialog, like the report dialog.
 */
export function CollectionDialog({
  open,
  editing,
  onClose,
  onCreated,
}: {
  open: boolean;
  /** The collection being edited, or null to make one. */
  editing: CollectionFields | null;
  onClose: () => void;
  onCreated?: (created: { _id: Id<"collections">; slug: string }) => Promise<void> | void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const create = useMutation(api.collections.create);
  const edit = useMutation(api.collections.edit);
  const [title, setTitle] = useState(editing?.title ?? "");
  const [description, setDescription] = useState(editing?.description ?? "");
  const [isPublic, setPublic] = useState(editing ? editing.visibility === "public" : true);
  const [isTour, setTour] = useState(editing?.isTour ?? false);
  const mention = useMentionPicker({
    value: description,
    onChange: setDescription,
    context: { collectionId: editing?._id ?? null },
    enabled: isPublic,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  function close() {
    setError(null);
    setBusy(false);
    onClose();
  }

  async function submit() {
    if (busy || !title.trim()) return;
    setBusy(true);
    setError(null);
    const fields = {
      title: title.trim(),
      description: description.trim() || null,
      visibility: isPublic ? ("public" as const) : ("private" as const),
      isTour,
    };
    try {
      if (editing) await edit({ collectionId: editing._id, ...fields });
      else await onCreated?.(await create(fields));
      close();
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={ref}
      onClose={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
      aria-labelledby="collection-title"
      className="m-auto w-[min(92vw,440px)] rounded-xl border border-line bg-surface p-0 text-ink shadow-[0_8px_30px_rgba(0,0,0,0.12)] backdrop:bg-black/40"
    >
      <form
        className="p-5"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <h2 id="collection-title" className="font-serif text-xl font-semibold">
          {editing ? (editing.isTour ? "Edit tour" : "Edit collection") : "New collection"}
        </h2>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={MAX_COLLECTION_TITLE}
          placeholder="Title"
          aria-label="Title"
          autoFocus
          className="mt-3 block h-10 w-full rounded-md border border-line bg-bg px-3 text-[16px] placeholder:text-ink-3 focus:border-line-strong focus:outline-none sm:text-[14px]"
        />
        <textarea
          value={description}
          {...mention.fieldProps}
          onKeyDown={(e) => {
            mention.onKeyDown(e);
          }}
          onChange={(e) => {
            setDescription(e.target.value);
            autoGrow(e.target);
          }}
          rows={3}
          placeholder="What ties these together? (optional)"
          aria-label="Description"
          className="mt-2 block max-h-60 w-full resize-none rounded-md border border-line bg-bg px-3 py-2 text-[16px] placeholder:text-ink-3 focus:border-line-strong focus:outline-none sm:text-[14px]"
        />
        {mention.popover}
        <div className="mt-1 flex justify-end">
          <Remaining length={description.length} max={MAX_COLLECTION_DESCRIPTION} />
        </div>
        <label className="mt-1 flex cursor-pointer items-start gap-3 rounded-md py-1 text-[14px]">
          <input
            type="checkbox"
            checked={isPublic}
            onChange={(e) => setPublic(e.target.checked)}
            className="mt-0.5 size-4 accent-[var(--accent)]"
          />
          <span>
            Public
            <span className="block text-[13px] text-ink-3">
              Anyone can see it, its notes and its code. Your snippets&apos; own notes stay private.
            </span>
          </span>
        </label>
        <label className="mt-1 flex cursor-pointer items-start gap-3 rounded-md py-1 text-[14px]">
          <input
            type="checkbox"
            checked={isTour}
            onChange={(e) => setTour(e.target.checked)}
            className="mt-0.5 size-4 accent-[var(--accent)]"
          />
          <span>
            Tour
            <span className="block text-[13px] text-ink-3">
              Read one step at a time in the reader, with your notes beside the code. Steps can be files from one
              repository.
            </span>
          </span>
        </label>
        {error && (
          <p role="alert" className="mt-2 text-[13px] text-danger">
            {error}
          </p>
        )}
        <div className="mt-4 flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy || !title.trim() || description.length > MAX_COLLECTION_DESCRIPTION}>
            {editing ? "Save" : "Create"}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
