"use client";

import { useEffect, useRef, useState } from "react";
import { errorMessage } from "@/components/posts/composer";
import { Button } from "@/components/ui/button";

/**
 * Asks for a short name: a new folder or collection, or a rename. A native
 * modal dialog, like the report dialog. `onSave` throws to show an error.
 */
export function NameDialog({
  title,
  initial = "",
  maxLength,
  action,
  open,
  onSave,
  onClose,
}: {
  title: string;
  initial?: string;
  maxLength: number;
  /** The submit button's label. */
  action: string;
  open: boolean;
  onSave: (name: string) => Promise<void>;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  function close() {
    setName(initial);
    setError(null);
    setBusy(false);
    onClose();
  }

  async function submit() {
    if (busy || !name.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await onSave(name.trim());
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
      aria-label={title}
      className="m-auto w-[min(92vw,380px)] rounded-xl border border-line bg-surface p-0 text-ink shadow-[0_8px_30px_rgba(0,0,0,0.12)] backdrop:bg-black/40"
    >
      <form
        className="p-5"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <h2 className="font-serif text-xl font-semibold">{title}</h2>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={maxLength}
          aria-label="Name"
          autoFocus
          className="mt-3 block h-10 w-full rounded-md border border-line bg-bg px-3 text-[16px] focus:border-line-strong focus:outline-none sm:text-[14px]"
        />
        {error && (
          <p role="alert" className="mt-2 text-[13px] text-danger">
            {error}
          </p>
        )}
        <div className="mt-4 flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy || !name.trim()}>
            {action}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
