/**
 * Navigation glyphs with outline (idle) and filled (active) forms, drawn on a
 * 24px grid with a 1.75 stroke so they sit evenly beside Geist.
 */

type GlyphProps = { active?: boolean; className?: string };

const base = {
  width: 24,
  height: 24,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.75,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

export function HomeGlyph({ active, className }: GlyphProps) {
  return (
    <svg {...base} className={className}>
      <path
        d="M4 10.2 12 4l8 6.2V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z"
        fill={active ? "currentColor" : "none"}
      />
    </svg>
  );
}

export function SearchGlyph({ active, className }: GlyphProps) {
  return (
    <svg {...base} className={className} strokeWidth={active ? 2.4 : 1.75}>
      <circle cx="10.5" cy="10.5" r="6.25" />
      <path d="m15.25 15.25 4.5 4.5" />
    </svg>
  );
}

export function PersonGlyph({ active, className }: GlyphProps) {
  return (
    <svg {...base} className={className}>
      <circle cx="12" cy="8.5" r="3.75" fill={active ? "currentColor" : "none"} />
      <path d="M4.75 19.5c.9-3.4 3.8-5.25 7.25-5.25s6.35 1.85 7.25 5.25" fill={active ? "currentColor" : "none"} />
    </svg>
  );
}

export function PenGlyph({ className }: GlyphProps) {
  return (
    <svg {...base} className={className}>
      <path d="M4 20h4L19.3 8.7a2.1 2.1 0 0 0 0-3L18.3 4.7a2.1 2.1 0 0 0-3 0L4 16z" />
      <path d="m13.5 6.5 4 4" />
    </svg>
  );
}

export function GitHubGlyph({ className }: GlyphProps) {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden className={className}>
      <path
        fill="currentColor"
        d="M12 2.25a9.75 9.75 0 0 0-3.08 19c.49.09.67-.21.67-.47v-1.65c-2.72.59-3.29-1.31-3.29-1.31-.44-1.13-1.08-1.43-1.08-1.43-.89-.61.07-.6.07-.6.98.07 1.5 1.01 1.5 1.01.87 1.5 2.29 1.06 2.85.81.09-.63.34-1.06.62-1.31-2.17-.25-4.45-1.09-4.45-4.83 0-1.07.38-1.94 1.01-2.62-.1-.25-.44-1.24.1-2.59 0 0 .82-.26 2.68 1a9.3 9.3 0 0 1 4.88 0c1.86-1.26 2.68-1 2.68-1 .54 1.35.2 2.34.1 2.59.63.68 1 1.55 1 2.62 0 3.75-2.28 4.58-4.46 4.82.35.3.66.9.66 1.81v2.69c0 .26.18.57.68.47A9.75 9.75 0 0 0 12 2.25"
      />
    </svg>
  );
}

export function BellGlyph({ active, className }: GlyphProps) {
  return (
    <svg {...base} className={className}>
      <path
        d="M6.25 16.5V10.5a5.75 5.75 0 0 1 11.5 0v6l1.5 2H4.75z"
        fill={active ? "currentColor" : "none"}
      />
      <path d="M10 20.5a2.1 2.1 0 0 0 4 0" />
    </svg>
  );
}

/** The snippet library: a stack of cards. Active is a heavier stroke. */
export function LibraryGlyph({ active, className }: GlyphProps) {
  return (
    <svg {...base} className={className} strokeWidth={active ? 2.4 : 1.75}>
      <rect x="4" y="9" width="16" height="11" rx="2" />
      <path d="M6.5 6h11M9 3h6" />
    </svg>
  );
}

export function BookmarkGlyph({ active, className }: GlyphProps) {
  return (
    <svg {...base} className={className}>
      <path d="M6.5 4.75h11v15l-5.5-3.75-5.5 3.75z" fill={active ? "currentColor" : "none"} />
    </svg>
  );
}
