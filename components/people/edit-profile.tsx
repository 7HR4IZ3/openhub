"use client";

import { useMutation } from "convex/react";
import { useEffect, useRef, useState } from "react";
import { api } from "@/convex/_generated/api";
import { errorMessage, Remaining } from "@/components/posts/composer";
import { Button } from "@/components/ui/button";
import { PencilIcon } from "@/components/ui/action-icons";
import { MAX_BIO, MAX_WEBSITE } from "@/lib/source";

const FIELD =
  "block w-full rounded-md border border-line bg-bg px-3 text-[16px] focus:border-line-strong focus:outline-none sm:text-[14px]";

/** The pencil on your own profile: a small dialog for the bio and website. */
export function EditProfile({ bio, website }: { bio: string | null; website: string | null }) {
  const ref = useRef<HTMLDialogElement>(null);
  const update = useMutation(api.users.updateProfile);
  const [open, setOpen] = useState(false);
  const [draftBio, setBio] = useState(bio ?? "");
  const [draftSite, setSite] = useState(website ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  function start() {
    setBio(bio ?? "");
    setSite(website ?? "");
    setError(null);
    setBusy(false);
    setOpen(true);
  }

  async function submit() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await update({ bio: draftBio, website: draftSite });
      setOpen(false);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        className="rounded-full"
        onClick={start}
        aria-label="Edit profile"
        title="Edit profile"
      >
        <PencilIcon className="size-[15px]" />
      </Button>
      <dialog
        ref={ref}
        onClose={() => setOpen(false)}
        onClick={(e) => {
          if (e.target === ref.current) setOpen(false);
        }}
        aria-label="Edit profile"
        className="m-auto w-[min(92vw,420px)] rounded-xl border border-line bg-surface p-0 text-ink shadow-[0_8px_30px_rgba(0,0,0,0.12)] backdrop:bg-black/40"
      >
        <form
          className="p-5"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <h2 className="font-serif text-xl font-semibold">Edit profile</h2>
          <label className="mt-4 block text-[13px] font-medium text-ink-2" htmlFor="profile-bio">
            Bio
          </label>
          <textarea
            id="profile-bio"
            value={draftBio}
            onChange={(e) => setBio(e.target.value.replace(/\s*\n\s*/g, " "))}
            rows={3}
            placeholder="What do you like reading?"
            className={`${FIELD} mt-1.5 resize-none py-2 leading-snug`}
          />
          <div className="mt-1 flex justify-end">
            <Remaining length={draftBio.trim().length} max={MAX_BIO} />
          </div>
          <label className="block text-[13px] font-medium text-ink-2" htmlFor="profile-site">
            Website
          </label>
          <input
            id="profile-site"
            value={draftSite}
            onChange={(e) => setSite(e.target.value)}
            maxLength={MAX_WEBSITE}
            inputMode="url"
            placeholder="example.com"
            className={`${FIELD} mt-1.5 h-10`}
          />
          {error && (
            <p role="alert" className="mt-2 text-[13px] text-danger">
              {error}
            </p>
          )}
          <div className="mt-5 flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy || draftBio.trim().length > MAX_BIO}>
              Save
            </Button>
          </div>
        </form>
      </dialog>
    </>
  );
}
