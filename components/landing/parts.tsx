import type { CSSProperties, ReactNode } from "react";
import { spellCalendar, tokenize, type Token } from "@/lib/landing";
import { cn } from "@/lib/utils";

/**
 * A product screenshot from public/landing, in the reader's colour scheme:
 * the browser downloads only the light or the dark file.
 */
export function Shot({
  name,
  alt,
  width,
  height,
  eager = false,
  className,
}: {
  name: string;
  alt: string;
  width: number;
  height: number;
  eager?: boolean;
  className?: string;
}) {
  return (
    <picture className={cn("wl-shot", className)}>
      <source srcSet={`/landing/${name}-dark.webp`} media="(prefers-color-scheme: dark)" />
      <img
        src={`/landing/${name}-light.webp`}
        alt={alt}
        width={width}
        height={height}
        loading={eager ? "eager" : "lazy"}
        decoding="async"
        draggable={false}
      />
    </picture>
  );
}

/**
 * Code coloured by `tokenize`, one `.wl-ln` per line. `start` is the file's
 * number for the code's first line; `first` and `last` pick a range of it.
 */
export function CodeLines({
  code,
  start = 1,
  first = start,
  last,
  lineClass,
  numbers = true,
}: {
  code: string;
  start?: number;
  first?: number;
  last?: number;
  lineClass?: (n: number) => string | undefined;
  numbers?: boolean;
}) {
  const lines = tokenize(code);
  const shown = lines.slice(first - start, last === undefined ? lines.length : last - start + 1);
  return (
    <>
      {shown.map((tokens, i) => {
        const n = first + i;
        return (
          <span key={n} className={cn("wl-ln", lineClass?.(n))} style={{ "--i": i } as CSSProperties}>
            {numbers && <span className="wl-no">{n}</span>}
            <span className="wl-src">{tokens.length === 0 ? " " : tokens.map((t, j) => <Tok key={j} t={t} />)}</span>
          </span>
        );
      })}
    </>
  );
}

function Tok({ t }: { t: Token }) {
  return t.kind === "plain" ? <>{t.text}</> : <span className={`tk-${t.kind}`}>{t.text}</span>;
}

/** A letter avatar in one of the avatar hues (1–6). */
export function Face({ letter, hue, className }: { letter: string; hue: number; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("wl-av", className)}
      style={{ "--av": `var(--avatar-${hue})`, "--av-ink": `var(--avatar-${hue}-ink)` } as CSSProperties}
    >
      {letter}
    </span>
  );
}

/**
 * A contributions calendar with a word hidden in it. The word's cells glow
 * amber as a wave passes, and near the pointer.
 */
export function CalendarSpell({ word, cols, className }: { word: string; cols: number; className?: string }) {
  const cells = spellCalendar(word, cols);
  return (
    <div className={cn("wl-cal", className)} style={{ "--cols": cols } as CSSProperties} aria-hidden>
      {cells.map((c) => (
        <i
          key={`${c.col}:${c.row}`}
          data-step={c.step}
          data-glyph={c.glyph ? "" : undefined}
          style={{ "--c": c.col, "--r": c.row } as CSSProperties}
        />
      ))}
    </div>
  );
}

/** The small label over a section title, with an optional section number. */
export function Kicker({ n, children }: { n?: string; children: ReactNode }) {
  return (
    <p className="wl-kicker">
      {n && <span className="wl-num">{n}</span>}
      {children}
    </p>
  );
}
