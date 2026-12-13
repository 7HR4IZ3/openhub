"use client";

import { Cross2Icon } from "@radix-ui/react-icons";
import { useMutation } from "convex/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import {
  formatDuration,
  IMAGE_TYPES,
  isImageType,
  isVideoType,
  MAX_IMAGE_BYTES,
  MAX_IMAGES,
  MAX_VIDEO_BYTES,
  MAX_VIDEO_MS,
  VIDEO_TYPES,
} from "@/lib/source";
import { cn } from "@/lib/utils";
import { errorMessage } from "./composer";

export type DraftImage = {
  key: string;
  /** A local object URL, for the preview. */
  preview: string;
  /** Set once the upload is registered. */
  storageId: Id<"_storage"> | null;
  /** A video's length; null for an image. */
  durationMs: number | null;
};

export const IMAGE_ACCEPT = [...IMAGE_TYPES, ...VIDEO_TYPES].join(",");

/** Whether more can be added: up to four images, or nothing beside a video. */
export function canAddMedia(images: DraftImage[]): boolean {
  return images.length < MAX_IMAGES && !images.some((i) => i.durationMs !== null);
}

/** A video file's length, read by the browser (Convex can't). */
function videoDuration(src: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video");
    video.preload = "metadata";
    video.onloadedmetadata = () => resolve(video.duration * 1000);
    video.onerror = () => reject(new Error("That video can't be played here."));
    video.src = src;
  });
}

/** Every image uploaded. */
export function imagesReady(images: DraftImage[]): boolean {
  return images.every((i) => i.storageId !== null);
}

/**
 * Write's images, for each part of a post or thread: uploads each chosen
 * file straight to Convex storage (the upload URL is rate limited) and
 * registers it. The server checks them again when the post is published.
 * Each image's `key` is unique across parts.
 */
export function useImageUploads(onError: (message: string) => void) {
  const uploadUrl = useMutation(api.media.uploadUrl);
  const register = useMutation(api.media.register);
  const [byPart, setByPart] = useState<DraftImage[][]>([]);
  /** Applies `change` to every part's list. */
  const setImages = useCallback(
    (change: (list: DraftImage[]) => DraftImage[], part: number | null = null) =>
      setByPart((all) => {
        const next = [...all];
        while (part !== null && next.length <= part) next.push([]);
        return next.map((list, i) => (part === null || i === part ? change(list) : list));
      }),
    [],
  );
  const previews = useRef(new Set<string>());

  useEffect(() => {
    const urls = previews.current;
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  const drop = useCallback(
    (key: string) => {
      setImages((list) => {
        const gone = list.find((i) => i.key === key);
        if (gone) {
          URL.revokeObjectURL(gone.preview);
          previews.current.delete(gone.preview);
        }
        return list.filter((i) => i.key !== key);
      });
    },
    [setImages],
  );

  /** Removes a part's images; later parts' move up a place. */
  function removePart(part: number) {
    setByPart((all) => {
      for (const image of all[part] ?? []) {
        URL.revokeObjectURL(image.preview);
        previews.current.delete(image.preview);
      }
      return all.filter((_, i) => i !== part);
    });
  }

  async function add(part: number, files: File[]) {
    const images = byPart[part] ?? [];
    const videos = files.filter((f) => isVideoType(f.type));
    if (videos.length > 0 && (files.length > 1 || images.length > 0)) {
      return onError("A post can have four images or one video, not both.");
    }
    const room = MAX_IMAGES - images.length;
    if (files.length > room) onError(`A post can have at most ${MAX_IMAGES} images.`);
    await Promise.all(
      files.slice(0, Math.max(0, room)).map(async (file) => {
        const video = isVideoType(file.type);
        if (!video && !isImageType(file.type))
          return onError("Images must be PNG, JPEG, GIF or WebP; videos MP4 or WebM.");
        if (!video && file.size > MAX_IMAGE_BYTES) return onError("Images can be at most 8 MB.");
        if (video && file.size > MAX_VIDEO_BYTES) return onError("Videos can be at most 50 MB.");
        const key = crypto.randomUUID();
        const preview = URL.createObjectURL(file);
        previews.current.add(preview);
        let durationMs: number | null = null;
        if (video) {
          try {
            durationMs = await videoDuration(preview);
          } catch (e) {
            URL.revokeObjectURL(preview);
            return onError(errorMessage(e));
          }
          if (!Number.isFinite(durationMs) || durationMs > MAX_VIDEO_MS) {
            URL.revokeObjectURL(preview);
            return onError("Videos can be at most 60 seconds.");
          }
        }
        setImages((list) => [...list, { key, preview, storageId: null, durationMs }], part);
        try {
          const url = await uploadUrl();
          const res = await fetch(url, { method: "POST", headers: { "Content-Type": file.type }, body: file });
          if (!res.ok) throw new Error(`The ${video ? "video" : "image"} couldn't be uploaded. Try again.`);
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
    /** Each part's images. */
    of: (part: number): DraftImage[] => byPart[part] ?? [],
    all: byPart.flat(),
    add,
    remove: drop,
    removePart,
  };
}

/** Each image's preview, with × to remove it. */
export function ImageFields({ images, onRemove }: { images: DraftImage[]; onRemove: (key: string) => void }) {
  if (images.length === 0) return null;
  return (
    <ul className="mb-3 grid grid-cols-2 gap-3">
      {images.map((image, i) => (
        <li key={image.key} className="min-w-0">
          <div className="relative overflow-hidden rounded-xl border border-line bg-sunken">
            {image.durationMs !== null ? (
              <>
                <video
                  src={image.preview}
                  muted
                  playsInline
                  preload="metadata"
                  className={cn("aspect-video w-full bg-black object-contain", !image.storageId && "opacity-50")}
                />
                <span className="absolute bottom-1.5 left-1.5 rounded-full bg-black/60 px-2 py-0.5 font-mono text-[11px] text-white backdrop-blur-sm">
                  {formatDuration(image.durationMs)}
                </span>
              </>
            ) : (
              // eslint-disable-next-line @next/next/no-img-element -- a local preview
              <img
                src={image.preview}
                alt=""
                className={cn("aspect-[4/3] w-full object-cover", !image.storageId && "opacity-50")}
              />
            )}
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
              aria-label={image.durationMs !== null ? "Remove video" : `Remove image ${i + 1}`}
              title="Remove"
              className="absolute top-1.5 right-1.5 grid size-7 place-items-center rounded-full bg-black/60 text-white backdrop-blur-sm hover:bg-black/80"
            >
              <Cross2Icon />
            </button>
          </div>
        </li>
      ))}
    </ul>
  );
}
