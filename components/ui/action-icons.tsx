/**
 * Outline icons for post actions and reactions, on the same 24px grid and
 * stroke as the navigation glyphs. They stay outlined when active: the
 * state shows in colour and a heavier stroke, never a fill.
 */

type IconProps = { active?: boolean; className?: string };

function Svg({ active, className, children }: IconProps & { children: React.ReactNode }) {
  return (
    <svg
      width={24}
      height={24}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={active ? 2.25 : 1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={className}
    >
      {children}
    </svg>
  );
}

export function ReplyIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M4.5 11.5a7.5 7.5 0 1 1 3.9 6.6L4.5 19.5l1.3-3.7a7.4 7.4 0 0 1-1.3-4.3z" />
    </Svg>
  );
}

export function HeartIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M12 19.5c-.4 0-8-4.6-8-10.1A4.4 4.4 0 0 1 8.4 5c1.6 0 2.9.8 3.6 2 .7-1.2 2-2 3.6-2A4.4 4.4 0 0 1 20 9.4c0 5.5-7.6 10.1-8 10.1z" />
    </Svg>
  );
}

export function BulbIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M9.5 17.5h5M10.5 20.5h3" />
      <path d="M12 3.5a6 6 0 0 0-3.6 10.8c.7.5 1.1 1.3 1.1 2.1v1.1h5v-1.1c0-.8.4-1.6 1.1-2.1A6 6 0 0 0 12 3.5z" />
    </Svg>
  );
}

export function BugIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <rect x="8" y="8" width="8" height="12" rx="4" />
      <path d="M9.5 8.2a2.5 2.5 0 0 1 5 0M12 12v8M8 12.5H4.5M16 12.5h3.5M8 9.5 5.5 7.5M16 9.5l2.5-2M8 16.5l-3 2M16 16.5l3 2" />
    </Svg>
  );
}

export function SparkleIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M11 4.5l1.6 4.4a2 2 0 0 0 1.2 1.2l4.4 1.6-4.4 1.6a2 2 0 0 0-1.2 1.2L11 19l-1.6-4.5a2 2 0 0 0-1.2-1.2L3.8 11.7l4.4-1.6a2 2 0 0 0 1.2-1.2z" />
      <path d="M18.5 3.5v3M17 5h3" />
    </Svg>
  );
}

export function ZapIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M13.5 3 5.5 13.5h6l-1 7.5 8-10.5h-6z" />
    </Svg>
  );
}

export function BookmarkIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M6.5 5.5a1.5 1.5 0 0 1 1.5-1.5h8a1.5 1.5 0 0 1 1.5 1.5v14.5L12 16.2 6.5 20z" />
    </Svg>
  );
}

export function ShareIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M12 14.5v-11M8 7.5l4-4 4 4M5 12.5V19a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19v-6.5" />
    </Svg>
  );
}

export function CheckIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </Svg>
  );
}

export function EyeIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="3" />
    </Svg>
  );
}

export function RepoIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M5.5 18.5v-13A1.5 1.5 0 0 1 7 4h11.5v12.5H7a1.5 1.5 0 0 0-1.5 1.5A1.5 1.5 0 0 0 7 19.5h3" />
      <path d="M13 17.5v3.5l1.5-1 1.5 1v-3.5" />
    </Svg>
  );
}

export function RepostIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M7 19.5 4 16.5l3-3M4 16.5h12a3 3 0 0 0 3-3V12M17 4.5l3 3-3 3M20 7.5H8a3 3 0 0 0-3 3V12" />
    </Svg>
  );
}

/** A quote post: a pen writing over a line. */
export function QuoteIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M4.5 20h15" />
      <path d="M14.8 4.7a2 2 0 0 1 2.9 2.9L9.5 15.8 5.5 17l1.2-4z" />
    </Svg>
  );
}
