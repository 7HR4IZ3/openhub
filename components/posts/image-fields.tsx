"use client";

import { Cross2Icon } from "@radix-ui/react-icons";
import { useMutation } from "convex/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { IMAGE_TYPES, isImageType, MAX_ALT_CHARS, MAX_IMAGE_BYTES, MAX_IMAGES } from "@/lib/source";
import { errorMessage } from "./composer";

export type DraftImage = {
  key: string;
  /** A local object URL, for the preview. */
  preview: string;
  /** Set once the upload is registered. */
  storageId: Id<"_storage"> | null;
  alt: string;
};

export const IMAGE_ACCEPT = IMAGE_TYPES.join(",");

/** Every image uploaded and described. */
export function imagesReady(images: DraftImage[]): boolean {
  return images.every((i) => i.storageId !== null && i.alt.trim().length > 0 && i.alt.length <= MAX_ALT_CHARS);
}

/**
 * Write's images: uploads each chosen file straight to Convex storage (the
 * upload URL is rate limited) and registers it. The server checks them
 * again when the post is published.
 */
export function useImageUploads(onError: (message: string) => void) {
  const uploadUrl = useMutation(api.media.uploadUrl);
  const register = useMutation(api.media.register);
  const [images, setImages] = useState<DraftImage[]>([]);
  const previews = useRef(new Set<string>());

  useEffect(() => {
    const urls = previews.current;
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  const drop = useCallback((key: string) => {
    setImages((list) => {
      const gone = list.find((i) => i.key === key);
      if (gone) {
        URL.revokeObjectURL(gone.preview);
        previews.current.delete(gone.preview);
      }
      return list.filter((i) => i.key !== key);
    });
  }, []);

  async function add(files: File[]) {
    const room = MAX_IMAGES - images.length;
    if (files.length > room) onError(`A post can have at most ${MAX_IMAGES} images.`);
    await Promise.all(
      files.slice(0, Math.max(0, room)).map(async (file) => {
        if (!isImageType(file.type)) return onError("Images must be PNG, JPEG, GIF or WebP.");
        if (file.size > MAX_IMAGE_BYTES) return onError("Images can be at most 8 MB.");
        const key = crypto.randomUUID();
        const preview = URL.createObjectURL(file);
        previews.current.add(preview);
        setImages((list) => [...list, { key, preview, storageId: null, alt: "" }]);
        try {
          const url = await uploadUrl();
          const res = await fetch(url, { method: "POST", headers: { "Content-Type": file.type }, body: file });
          if (!res.ok) throw new Error("The image couldn't be uploaded. Try again.");
          const { storageId } = (await res.json()) as { storageId: Id<"_storage"> };
          const problem = await register({ storageId });
          if (problem) throw new Error(problem);
          setImages((list) => list.map((i) => (i.key === key ? { ...i, storageId } : i)));
        } catch (e) {
          drop(key);
          onError(errorMessage(e));
        }
      }),
    );
  }

  return {
    images,
    add,
    remove: drop,
    describe: (key: string, alt: string) => setImages((list) => list.map((i) => (i.key === key ? { ...i, alt } : i))),
  };
}

/** Each image's preview, a required description and ×. */
export function ImageFields({
  images,
  onDescribe,
  onRemove,
}: {
  images: DraftImage[];
  onDescribe: (key: string, alt: string) => void;
  onRemove: (key: string) => void;
}) {
  if (images.length === 0) return null;
  return (
    <ul className="mb-3 grid grid-cols-2 gap-3">
      {images.map((image, i) => (
        <li key={image.key} className="min-w-0">
          <div className="relative overflow-hidden rounded-xl border border-line bg-sunken">
            {/* eslint-disable-next-line @next/next/no-img-element -- a local preview */}
            <img
              src={image.preview}
              alt=""
              className={
                image.storageId ? "aspect-[4/3] w-full object-cover" : "aspect-[4/3] w-full object-cover opacity-50"
              }
            />
            {!image.storageId && (
              <span
                role="status"
                aria-label="Uploading"
                className="absolute inset-0 m-auto size-6 animate-spin rounded-full border-2 border-white/40 border-t-white"
              />
            )}
            <button
              type="button"
              onClick={() => onRemove(image.key)}
              aria-label={`Remove image ${i + 1}`}
              title="Remove"
              className="absolute top-1.5 right-1.5 grid size-7 place-items-center rounded-full bg-black/60 text-white backdrop-blur-sm hover:bg-black/80"
            >
              <Cross2Icon />
            </button>
          </div>
          <label htmlFor={`alt-${image.key}`} className="sr-only">
            Describe image {i + 1}
          </label>
          <textarea
            id={`alt-${image.key}`}
            value={image.alt}
            onChange={(e) => onDescribe(image.key, e.target.value)}
            maxLength={MAX_ALT_CHARS}
            rows={2}
            required
            placeholder="Describe this image"
            className="mt-1.5 block w-full resize-none rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[16px] leading-snug placeholder:text-ink-3 focus:border-line-strong focus:outline-none sm:text-[13px]"
          />
        </li>
      ))}
    </ul>
  );
}
