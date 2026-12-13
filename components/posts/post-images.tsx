"use client";

import { ChevronLeftIcon, ChevronRightIcon, Cross2Icon } from "@radix-ui/react-icons";
import { useEffect, useRef, useState } from "react";
import type { PostView } from "@/convex/model";
import { cn } from "@/lib/utils";

type Image = PostView["images"][number];

/**
 * A post's images: one wide, two side by side, three as one tall and two
 * stacked, four in a square. Each opens the lightbox; "ALT" shows its
 * description in place.
 */
export function PostImages({ images, className }: { images: Image[]; className?: string }) {
  const [open, setOpen] = useState<number | null>(null);
  if (images.length === 0) return null;
  const n = images.length;
  return (
    <>
      <div
        className={cn(
          "grid gap-0.5 overflow-hidden rounded-xl border border-line",
          n === 1 ? "grid-cols-1" : "aspect-[16/10] grid-cols-2",
          n > 2 && "grid-rows-2",
          className,
        )}
      >
        {images.map((image, i) => (
          <Tile
            key={image.url}
            image={image}
            single={n === 1}
            onOpen={() => setOpen(i)}
            className={cn(n === 3 && i === 0 && "row-span-2")}
          />
        ))}
      </div>
      <Lightbox images={images} index={open} onIndex={setOpen} />
    </>
  );
}

function Tile({
  image,
  single,
  onOpen,
  className,
}: {
  image: Image;
  single: boolean;
  onOpen: () => void;
  className?: string;
}) {
  const [showAlt, setShowAlt] = useState(false);
  return (
    <div className={cn("relative min-h-0 bg-sunken", className)}>
      <button type="button" onClick={onOpen} className="block size-full" aria-label={`Open image: ${image.alt}`}>
        {/* eslint-disable-next-line @next/next/no-img-element -- served from Convex storage, sized by the grid */}
        <img
          src={image.url}
          alt={image.alt}
          loading="lazy"
          className={cn("size-full object-cover", single && "max-h-[520px] min-h-40 object-contain")}
        />
      </button>
      <button
        type="button"
        onClick={() => setShowAlt((s) => !s)}
        aria-expanded={showAlt}
        aria-label="Image description"
        className="absolute bottom-2 left-2 rounded bg-black/65 px-1.5 py-0.5 text-[11px] font-semibold tracking-wide text-white backdrop-blur-sm hover:bg-black/80"
      >
        ALT
      </button>
      {showAlt && (
        <div className="absolute inset-x-2 bottom-9 max-h-[70%] overflow-auto rounded-lg bg-black/80 px-3 py-2 text-[13px] leading-snug text-white backdrop-blur-sm">
          {image.alt}
        </div>
      )}
    </div>
  );
}

/** A full-screen view of one image at a time, with its description. */
function Lightbox({
  images,
  index,
  onIndex,
}: {
  images: Image[];
  index: number | null;
  onIndex: (index: number | null) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (index !== null && !dialog.open) dialog.showModal();
    if (index === null && dialog.open) dialog.close();
  }, [index]);
  const image = index === null ? null : images[index];
  const many = images.length > 1;
  const step = (by: number) => index !== null && onIndex((index + by + images.length) % images.length);
  return (
    <dialog
      ref={ref}
      onClose={() => onIndex(null)}
      onClick={(e) => {
        // A click on the backdrop, outside the picture, closes it.
        if (e.target === e.currentTarget) onIndex(null);
      }}
      onKeyDown={(e) => {
        if (!many) return;
        if (e.key === "ArrowRight") step(1);
        if (e.key === "ArrowLeft") step(-1);
      }}
      aria-label="Image"
      className="m-0 h-dvh max-h-none w-dvw max-w-none bg-transparent p-0 backdrop:bg-black/90"
    >
      {image && (
        <div
          className="flex size-full flex-col items-center justify-center gap-3 p-4 sm:p-10"
          onClick={(e) => {
            if (e.target === e.currentTarget) onIndex(null);
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- served from Convex storage */}
          <img src={image.url} alt={image.alt} className="max-h-[80dvh] max-w-full rounded-md object-contain" />
          <p className="max-w-[60ch] text-center text-[14px] leading-snug text-white/85">{image.alt}</p>
        </div>
      )}
      <button
        type="button"
        onClick={() => onIndex(null)}
        aria-label="Close"
        className="fixed top-3 right-3 grid size-10 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20"
      >
        <Cross2Icon className="size-5" />
      </button>
      {many && (
        <>
          <button
            type="button"
            onClick={() => step(-1)}
            aria-label="Previous image"
            className="fixed top-1/2 left-3 grid size-10 -translate-y-1/2 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20"
          >
            <ChevronLeftIcon className="size-5" />
          </button>
          <button
            type="button"
            onClick={() => step(1)}
            aria-label="Next image"
            className="fixed top-1/2 right-3 grid size-10 -translate-y-1/2 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20"
          >
            <ChevronRightIcon className="size-5" />
          </button>
        </>
      )}
    </dialog>
  );
}
