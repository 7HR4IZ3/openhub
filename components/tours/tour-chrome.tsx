"use client";

import { ArrowLeftIcon, ArrowRightIcon, CheckIcon, Cross2Icon, TargetIcon } from "@radix-ui/react-icons";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { PostBody } from "@/components/posts/post-body";
import { ChevronDownIcon, TourIcon } from "@/components/ui/action-icons";
import { MAX_STRIP_SEGMENTS, segmentState, swipeDirection, tourStepUrl, type SegmentState } from "@/lib/tours";
import { cn } from "@/lib/utils";
import { useTourProgress } from "./progress";

/*
 * The parts of a tour step (F38) that respond to the reader: the bar on top
 * with a progress strip and an outline of every step, the note beside the
 * code (a sheet on phones, swiped for Back and Next), "Show the lines", and
 * `[` / `]` for the previous and next step.
 */

/** One row of the tour's outline, from `tours.step`. */
export type OutlineEntry = { kind: "file" | "snippet" | "post"; label: string | null; title: string | null };

export type TourNav = {
  /** The tour's page. */
  home: string;
  prev: string | null;
  next: string | null;
  n: number;
  count: number;
};

/** The tour itself, for the strip and the outline. */
export type TourInfo = { id: string; login: string; slug: string; outline: OutlineEntry[] };

/** The sticky bar: close, the tour's title, where you are in it (a button for the outline), and the strip. */
export function TourBar({ title, nav, tour }: { title: string; nav: TourNav; tour: TourInfo }) {
  const progress = useTourProgress(tour.id, nav.count, nav.n);
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <div className="sticky top-[env(safe-area-inset-top)] z-20 border-b border-line bg-bg/90 backdrop-blur-xl">
      <nav aria-label="Tour" className="flex h-11 items-center gap-2 pr-2 pl-2 md:pr-3 md:pl-4">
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
        <button
          ref={button}
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-haspopup="dialog"
          className="flex h-8 shrink-0 items-center gap-1 rounded-full pr-2 pl-3 text-[13px] text-ink-2 tabular-nums hover:bg-sunken hover:text-ink aria-expanded:bg-sunken aria-expanded:text-ink"
        >
          Step {nav.n} of {nav.count}
          <ChevronDownIcon className={cn("size-4 transition-transform", open && "rotate-180")} />
        </button>
      </nav>
      <ProgressStrip nav={nav} tour={tour} visited={progress.visited} />
      {open && (
        <TourOutline
          nav={nav}
          tour={tour}
          visited={progress.visited}
          anchor={button}
          onClose={(refocus) => {
            setOpen(false);
            if (refocus) button.current?.focus();
          }}
        />
      )}
    </div>
  );
}

/** A step's name in the outline and tooltips: its title, else its file, else what it is. */
function stepName(entry: OutlineEntry | undefined, k: number): string {
  if (entry?.title) return entry.title;
  if (entry?.label) return entry.label;
  return entry?.kind === "post" ? "A post" : entry?.kind === "snippet" ? "A snippet" : `Step ${k}`;
}

const SEGMENT: Record<SegmentState, string> = {
  current: "h-[5px] bg-accent",
  done: "h-[3px] bg-accent/45",
  visited: "h-[3px] bg-ink-3/60",
  ahead: "h-[3px] bg-line-strong",
};

/**
 * One tappable segment per step under the bar: done, current, visited ahead
 * and not yet read look different. Long tours get a plain progress bar.
 */
function ProgressStrip({ nav, tour, visited }: { nav: TourNav; tour: TourInfo; visited: ReadonlySet<number> }) {
  if (nav.count > MAX_STRIP_SEGMENTS) {
    return (
      <div
        role="progressbar"
        aria-label="Tour progress"
        aria-valuemin={1}
        aria-valuemax={nav.count}
        aria-valuenow={nav.n}
        className="flex h-3.5 items-center px-3 md:px-4"
      >
        <div className="h-[3px] w-full overflow-hidden rounded-full bg-line-strong">
          <div className="h-full rounded-full bg-accent" style={{ width: `${(nav.n / nav.count) * 100}%` }} />
        </div>
      </div>
    );
  }
  return (
    <ol aria-label="Steps" className="flex gap-[3px] px-3 md:px-4">
      {Array.from({ length: nav.count }, (_, i) => {
        const k = i + 1;
        const state = segmentState(k, nav.n, visited);
        const name = `Step ${k}: ${stepName(tour.outline[i], k)}`;
        return (
          <li key={k} className="min-w-0 flex-1">
            <Link
              href={tourStepUrl(tour.login, tour.slug, k)}
              title={name}
              aria-label={name}
              aria-current={state === "current" ? "step" : undefined}
              data-state={state}
              className="group flex h-3.5 items-center"
            >
              <span
                className={cn(
                  "block w-full rounded-full transition-[height,background-color] group-hover:h-[5px]",
                  SEGMENT[state],
                )}
              />
            </Link>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Every step, from "Step n of N": number, title and file. A dropdown under
 * the bar from 768px, a sheet from the bottom below that. Escape, a click
 * outside and going to a step close it.
 */
function TourOutline({
  nav,
  tour,
  visited,
  anchor,
  onClose,
}: {
  nav: TourNav;
  tour: TourInfo;
  visited: ReadonlySet<number>;
  anchor: React.RefObject<HTMLButtonElement | null>;
  onClose: (refocus: boolean) => void;
}) {
  const pathname = usePathname();
  const opened = useRef(pathname);
  const list = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ top: number; right: number } | null>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  // Placed under the button on wide screens.
  useLayoutEffect(() => {
    const place = () => {
      const r = anchor.current?.getBoundingClientRect();
      setAt(r && window.innerWidth >= 768 ? { top: r.bottom + 6, right: window.innerWidth - r.right } : null);
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [anchor]);

  // The current step in view, and focus inside.
  useEffect(() => {
    const box = list.current;
    const current = box?.querySelector<HTMLElement>('[aria-current="step"]');
    if (!box || !current) return;
    // Only the list scrolls, not the page behind it.
    box.scrollTop = current.offsetTop - box.clientHeight / 2 + current.offsetHeight / 2;
    current.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close.current(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Going to another step closes it.
  useEffect(() => {
    if (pathname !== opened.current) close.current(false);
  }, [pathname]);

  return createPortal(
    <>
      <div aria-hidden className="fixed inset-0 z-40 bg-black/30 md:bg-transparent" onClick={() => onClose(false)} />
      <div
        role="dialog"
        aria-label="Steps of the tour"
        style={at ? { top: at.top, right: at.right } : undefined}
        className={cn(
          "fixed z-50 flex flex-col border-line bg-surface shadow-[0_12px_40px_rgba(0,0,0,0.18)]",
          at
            ? "max-h-[min(70dvh,560px)] w-[400px] rounded-xl border"
            : "inset-x-0 bottom-0 max-h-[75dvh] rounded-t-2xl border-t pb-[env(safe-area-inset-bottom)]",
        )}
      >
        {!at && (
          <div className="relative flex items-center gap-2 border-b border-line py-1 pr-1.5 pl-4">
            <span
              aria-hidden
              className="absolute top-1.5 left-1/2 h-1 w-9 -translate-x-1/2 rounded-full bg-line-strong"
            />
            <p className="flex-1 pt-1 text-[15px] font-semibold">Steps</p>
            <button
              type="button"
              onClick={() => onClose(true)}
              aria-label="Close"
              className="mt-1 flex size-10 items-center justify-center rounded-full text-ink-2 hover:bg-sunken hover:text-ink"
            >
              <Cross2Icon className="size-[18px]" />
            </button>
          </div>
        )}
        <div ref={list} className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain py-1.5">
          <ol>
            {Array.from({ length: nav.count }, (_, i) => {
              const k = i + 1;
              const entry = tour.outline[i];
              const current = k === nav.n;
              const seen = visited.has(k);
              return (
                <li key={k}>
                  <Link
                    href={tourStepUrl(tour.login, tour.slug, k)}
                    aria-current={current ? "step" : undefined}
                    onClick={() => onClose(false)}
                    className={cn(
                      "flex items-start gap-3 px-4 py-2.5 hover:bg-sunken focus-visible:bg-sunken",
                      current && "bg-accent-soft hover:bg-accent-soft",
                    )}
                  >
                    <span
                      className={cn(
                        "w-6 shrink-0 pt-px text-right text-[13px] tabular-nums",
                        current ? "font-semibold text-accent" : "text-ink-3",
                      )}
                    >
                      {k}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={cn("block text-[14px] leading-snug", current ? "font-semibold" : "text-ink")}>
                        {stepName(entry, k)}
                      </span>
                      {entry?.label && entry.title && (
                        <span className="mt-0.5 block truncate font-mono text-[12px] text-ink-3">{entry.label}</span>
                      )}
                    </span>
                    {seen && !current && (
                      <CheckIcon aria-label="Read" className="mt-0.5 size-4 shrink-0 text-accent/70" />
                    )}
                  </Link>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </>,
    document.body,
  );
}

/**
 * Puts the step's own lines back: clears any selection in the address
 * (the code view then falls back to the step's range), scrolls the first
 * line to the middle and pulses the lines.
 */
export function showStepLines(start: number) {
  const { pathname, search } = window.location;
  window.history.replaceState(window.history.state, "", pathname + search);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  document
    .querySelector(`.code-lines [data-line="${start}"]`)
    ?.scrollIntoView({ block: "center", behavior: still ? "auto" : "smooth" });
  // Two frames on, once the selection has been painted again.
  requestAnimationFrame(() => requestAnimationFrame(pulseStepLines));
}

let pulseTimer: ReturnType<typeof setTimeout> | null = null;

/** Briefly pulses the step's selected lines (not under reduced motion: see `[data-pulse]` in globals.css). */
export function pulseStepLines() {
  const el = document.querySelector<HTMLElement>("[data-tour-step]");
  if (!el) return;
  el.removeAttribute("data-pulse");
  // Restart the animation when it is already running.
  void el.offsetWidth;
  el.setAttribute("data-pulse", "");
  if (pulseTimer) clearTimeout(pulseTimer);
  pulseTimer = setTimeout(() => el.removeAttribute("data-pulse"), 1500);
}

/** On arriving at a step, its lines pulse once they are in view. */
export function TourArrival() {
  useEffect(() => {
    // After the code view's own two-frame scroll to the lines.
    let b = 0;
    const a = requestAnimationFrame(() => {
      b = requestAnimationFrame(() => requestAnimationFrame(pulseStepLines));
    });
    return () => {
      cancelAnimationFrame(a);
      cancelAnimationFrame(b);
    };
  }, []);
  return null;
}

/** Back and Next; the last step's Next returns to the tour's page. On phones, the lines' button sits between. */
function StepButtons({ nav, lines, className }: { nav: TourNav; lines?: number | null; className?: string }) {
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
      {lines != null && (
        <button
          type="button"
          onClick={() => showStepLines(lines)}
          aria-label="Show the lines"
          title="Show the lines"
          className="mx-auto flex size-9 items-center justify-center rounded-full text-ink-2 hover:bg-sunken hover:text-ink"
        >
          <TargetIcon className="size-[18px]" />
        </button>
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
export function TourPanel({
  label,
  note,
  nav,
  lines = null,
}: {
  label: string | null;
  note: string | null;
  nav: TourNav;
  /** The first of the step's lines, for "Show the lines"; null without a range in the code view. */
  lines?: number | null;
}) {
  return (
    <div className="flex max-h-[calc(100dvh-3.75rem)] flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-5 pb-4">
        <p className="text-[13px] font-medium text-ink-3">Step {nav.n}</p>
        {label && <p className="mt-1 font-mono text-[12px] break-all text-ink-2">{label}</p>}
        {lines !== null && (
          <button
            type="button"
            onClick={() => showStepLines(lines)}
            className="-ml-2 mt-1.5 inline-flex h-8 items-center gap-1.5 rounded-full px-2 text-[13px] font-medium text-accent hover:bg-accent-soft"
          >
            <TargetIcon /> Show the lines
          </button>
        )}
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
const TOUR_BAR = 72;

/**
 * The note on phones and tablets: a sheet above the tab bar with two lines
 * of the note and Back / Next. Tapping the note opens it to half the screen;
 * swiping the sheet sideways goes to the next or previous step.
 */
export function TourSheet({
  label,
  note,
  nav,
  lines = null,
}: {
  label: string | null;
  note: string | null;
  nav: TourNav;
  lines?: number | null;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const touch = useRef<{ x: number; y: number } | null>(null);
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
      onTouchStart={(e) => {
        const t = e.touches[0];
        touch.current = e.touches.length === 1 && t ? { x: t.clientX, y: t.clientY } : null;
      }}
      onTouchEnd={(e) => {
        const start = touch.current;
        const t = e.changedTouches[0];
        touch.current = null;
        if (!start || !t) return;
        const dir = swipeDirection(t.clientX - start.x, t.clientY - start.y);
        const to = dir === -1 ? (nav.next ?? nav.home) : dir === 1 ? nav.prev : null;
        if (to) router.push(to);
      }}
      onTouchCancel={() => {
        touch.current = null;
      }}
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
      <StepButtons nav={nav} lines={lines} className="px-4 py-2.5" />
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
