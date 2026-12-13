"use client";

import { useMutation } from "convex/react";
import { useEffect, useRef, useState } from "react";
import { api } from "@/convex/_generated/api";
import type { ModTarget, ReportReason } from "@/convex/schema";
import { errorMessage } from "@/components/posts/composer";
import { Button } from "@/components/ui/button";
import { REASON_LABELS, REASONS } from "./reasons";

const MAX_NOTE = 500;

/**
 * Reports a post or a person: a reason, an optional note, and a thank-you.
 * A native modal dialog, so focus, Escape and the backdrop come for free.
 */
export function ReportDialog({
  target,
  subject,
  open,
  onClose,
}: {
  target: ModTarget;
  /** "this post" or "@login". */
  subject: string;
  open: boolean;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const create = useMutation(api.reports.create);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  function close() {
    setReason(null);
    setNote("");
    setState("idle");
    setError(null);
    onClose();
  }

  async function submit() {
    if (!reason || state !== "idle") return;
    setState("sending");
    setError(null);
    try {
      await create({ target, reason, note: note.trim() || null });
      setState("sent");
    } catch (e) {
      setError(errorMessage(e));
      setState("idle");
    }
  }

  return (
    <dialog
      ref={ref}
      onClose={close}
      onClick={(e) => {
        // A click on the backdrop lands on the dialog element itself.
        if (e.target === ref.current) close();
      }}
      aria-labelledby="report-title"
      className="m-auto w-[min(92vw,420px)] rounded-xl border border-line bg-surface p-0 text-ink shadow-[0_8px_30px_rgba(0,0,0,0.12)] backdrop:bg-black/40"
    >
      {state === "sent" ? (
        <div className="p-5">
          <h2 id="report-title" className="font-serif text-xl font-semibold">
            Thanks for telling us
          </h2>
          <p className="mt-2 text-sm text-ink-2">
            A moderator will look at it. You won&apos;t be named to the person you reported.
          </p>
          <div className="mt-5 flex justify-end">
            <Button onClick={close}>Done</Button>
          </div>
        </div>
      ) : (
        <form
          className="p-5"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <h2 id="report-title" className="font-serif text-xl font-semibold">
            Report {subject}
          </h2>
          <fieldset className="mt-3">
            <legend className="sr-only">Reason</legend>
            {REASONS.map((r) => (
              <label
                key={r}
                className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 text-[15px] hover:bg-sunken"
              >
                <input
                  type="radio"
                  name="reason"
                  value={r}
                  checked={reason === r}
                  onChange={() => setReason(r)}
                  className="size-4 accent-[var(--accent)]"
                />
                {REASON_LABELS[r]}
              </label>
            ))}
          </fieldset>
          <label htmlFor="report-note" className="mt-3 block text-[13px] text-ink-3">
            Anything a moderator should know (optional)
          </label>
          <textarea
            id="report-note"
            value={note}
            maxLength={MAX_NOTE}
            onChange={(e) => setNote(e.target.value)}
            rows={3}
            className="mt-1 block w-full resize-none rounded-md border border-line bg-bg px-3 py-2 text-[16px] focus:border-line-strong focus:outline-none sm:text-[14px]"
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
            <Button type="submit" disabled={!reason || state === "sending"}>
              {state === "sending" ? "Sending…" : "Report"}
            </Button>
          </div>
        </form>
      )}
    </dialog>
  );
}
