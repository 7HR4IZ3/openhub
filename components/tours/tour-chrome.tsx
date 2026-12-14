"use client";

import { ArrowLeftIcon, ArrowRightIcon, Cross2Icon } from "@radix-ui/react-icons";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { PostBody } from "@/components/posts/post-body";
import { ChevronDownIcon, TourIcon } from "@/components/ui/action-icons";
import { cn } from "@/lib/utils";

/*
 * The parts of a tour step (F38) that respond to the reader: the bar on top,
 * the note beside the code (a sheet on phones), and `[` / `]` for the
 * previous and next step.
 */

export type TourNav = {
  /** The tour's page. */
  home: string;
  prev: string | null;
  next: string | null;
  n: number;
  count: number;
};

/** The sticky bar: close, the tour's title, and where you are in it. */
export function TourBar({ title, nav }: { title: string; nav: TourNav }) {
  return (
    <nav
      aria-label="Tour"
      className="sticky top-[env(safe-area-inset-top)] z-20 flex h-11 items-center gap-2 border-b border-line bg-bg/90 pr-3 pl-2 backdrop-blur-xl md:pr-4 md:pl-4"
    >
      <Link
        href={nav.home}
        aria-label="Leave the tour"
        title="Leave the tour"
        className="flex size-9 shrink-0 items-center justify-center rounded-full text-ink-2 hover:bg-sunken hover:text-ink"
      >
        <Cross2Icon className="size-[18px]" />
      </Link>
      <TourIcon className="size-[17px] shrink-0 text-accent" />
      <p className="min-w-0 flex-1 truncate text-[14px] font-semibold">{title}</p>
      <p className="shrink-0 text-[13px] text-ink-3 tabular-nums">
        Step {nav.n} of {nav.count}
      </p>
    </nav>
  );
}

/** Back and Next; the last step's Next returns to the tour's page. */
function StepButtons({ nav, className }: { nav: TourNav; className?: string }) {
  const button = "inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-[14px] font-semibold";
  return (
    <div className={cn("flex items-center gap-2", className)}>
      {nav.prev ? (
        <Link href={nav.prev} className={cn(button, "border border-line text-ink hover:bg-sunken")}>
          <ArrowLeftIcon /> Back
        </Link>
      ) : (
        <span className={cn(button, "border border-line text-ink-3 opacity-50")} aria-disabled>
          <ArrowLeftIcon /> Back
        </span>
      )}
      <Link href={nav.next ?? nav.home} className={cn(button, "ml-auto bg-ink text-bg hover:opacity-90")}>
        {nav.next ? (
          <>
            Next <ArrowRightIcon />
          </>
        ) : (
          "Finish"
        )}
      </Link>
    </div>
  );
}

/** The note beside the code, from 1024px up. */
export function TourPanel({ label, note, nav }: { label: string | null; note: string | null; nav: TourNav }) {
  return (
    <div className="flex max-h-[calc(100dvh-2.75rem)] flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-5 pb-4">
        <p className="text-[13px] font-medium text-ink-3">Step {nav.n}</p>
        {label && <p className="mt-1 font-mono text-[12px] break-all text-ink-2">{label}</p>}
        {note ? (
          <PostBody text={note} className="mt-3 text-[17px]" />
        ) : (
          <p className="mt-3 text-[14px] text-ink-3">No note for this step.</p>
        )}
      </div>
      <div className="border-t border-line px-5 py-3">
        <StepButtons nav={nav} />
        <p className="mt-2 text-center text-[12px] text-ink-3">
          <kbd className="font-mono">[</kbd> and <kbd className="font-mono">]</kbd> move between steps
        </p>
      </div>
    </div>
  );
}

/** Room kept for the reader's selection toolbar above the sheet, and for the sticky tour bar. */
const SELECTION_BAR = 72;
const TOUR_BAR = 64;

/**
 * The note on phones and tablets: a sheet above the tab bar with two lines
 * of the note and Back / Next. Tapping the note opens it to half the screen.
 */
export function TourSheet({ label, note, nav }: { label: string | null; note: string | null; nav: TourNav }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  // Its height, so the reader's selection toolbar and the page's end stay above it (0 where it is hidden).
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const root = document.documentElement;
    const measure = () => {
      const height = el.offsetHeight;
      root.style.setProperty("--bottom-sheet", `${height}px`);
      // Scrolling a line into view (the step's lines, "go to line") centres it in what the sheet,
      // the tab bar under it and the selection toolbar above it leave visible, below the tour bar.
      const covered = height > 0 ? window.innerHeight - el.getBoundingClientRect().top + SELECTION_BAR : 0;
      root.style.scrollPaddingBottom = covered > 0 ? `${covered}px` : "";
      root.style.scrollPaddingTop = height > 0 ? `${TOUR_BAR}px` : "";
    };
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--bottom-sheet");
      root.style.scrollPaddingBottom = "";
      root.style.scrollPaddingTop = "";
    };
  }, []);
  return (
    <div
      ref={ref}
      className="fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-30 border-t border-line bg-surface/95 shadow-[0_-8px_24px_rgba(0,0,0,0.08)] backdrop-blur-xl md:bottom-0 md:left-[88px] lg:hidden"
    >
      {note && (
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="block w-full px-4 pt-3 text-left"
        >
          <span className="flex items-center gap-2 text-[12px] font-medium text-ink-3">
            Step {nav.n}
            {label && <span className="min-w-0 truncate font-mono font-normal">{label}</span>}
            <ChevronDownIcon className={cn("ml-auto size-4 shrink-0 transition-transform", !open && "rotate-180")} />
          </span>
          <span className={cn("mt-1 block", open ? "max-h-[45dvh] overflow-y-auto" : "line-clamp-2")}>
            <PostBody text={note} className="text-[16px] leading-snug" />
          </span>
        </button>
      )}
      <StepButtons nav={nav} className="px-4 py-2.5" />
    </div>
  );
}

/** `[` and `]` go to the previous and next step, unless you are typing. */
export function TourKeys({ prev, next }: { prev: string | null; next: string | null }) {
  const router = useRouter();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      const to = e.key === "[" ? prev : e.key === "]" ? next : null;
      if (!to) return;
      e.preventDefault();
      router.push(to);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [prev, next, router]);
  return null;
}
