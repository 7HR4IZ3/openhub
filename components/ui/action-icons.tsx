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

export function ChevronDownIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M6 9.5l6 6 6-6" />
    </Svg>
  );
}

export function HashIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M9.5 4l-2 16M16.5 4l-2 16M5 9h15M4 15h15" />
    </Svg>
  );
}

export function CodeIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M8.5 7L3.5 12l5 5M15.5 7l5 5-5 5" />
    </Svg>
  );
}

export function TrendingIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M3.5 17l6-6 4 4 7-7.5" />
      <path d="M15 7.5h5.5V13" />
    </Svg>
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

/** A clock: a scheduled post. */
export function ClockIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </Svg>
  );
}

/** A page with a folded corner and lines: drafts. */
export function DraftsIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M14 3.5H7.5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2V8z" />
      <path d="M14 3.5V8h4.5M9 12.5h6M9 16h4" />
    </Svg>
  );
}

/** Three horizontal bars of different lengths: a poll. */
export function PollIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <rect x="4" y="5" width="12" height="3.5" rx="1.75" />
      <rect x="4" y="10.25" width="16" height="3.5" rx="1.75" />
      <rect x="4" y="15.5" width="8" height="3.5" rx="1.75" />
    </Svg>
  );
}

/** Two branches joined by arrows: compare two versions, or change code. */
export function ChangeIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="6" cy="6" r="2.25" />
      <circle cx="18" cy="18" r="2.25" />
      <path d="M6 8.25V14a4 4 0 0 0 4 4h5.5" />
      <path d="m13.5 15.5 2.25 2.5-2.25 2.5" />
      <path d="M18 15.75V10a4 4 0 0 0-4-4H8.5" />
      <path d="m10.5 8.5-2.25-2.5 2.25-2.5" />
    </Svg>
  );
}

/** A framed picture: a sun over hills. */
export function ImageIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
      <circle cx="9" cy="9.5" r="1.75" />
      <path d="m3.5 16.5 4.5-4.5 4 4 3-3 5.5 5.5" />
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

/** Code brackets with a plus: attach more code. */
export function AddCodeIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M8 7l-5 5 5 5" />
      <path d="M13 17l3-10" />
      <path d="M19 4v6M16 7h6" />
    </Svg>
  );
}

/** Three posts on a line: a thread. */
export function ThreadIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="6" cy="5.5" r="2" />
      <circle cx="6" cy="18.5" r="2" />
      <path d="M6 7.5v9" />
      <path d="M11 5.5h9M11 12h9M11 18.5h6" />
    </Svg>
  );
}

export function QuestionIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M9.6 9.4a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2.2-2.4 3.7" />
      <path d="M12 17h.01" />
    </Svg>
  );
}

/** An accepted answer. */
export function AnsweredIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M8.2 12.3l2.5 2.5 5-5.3" />
    </Svg>
  );
}

/** An open book: readable picks ("Good first reads"). */
export function BookIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M12 6.5C10.5 5.2 8.3 4.5 5.5 4.5h-2v13h2c2.8 0 5 .7 6.5 2 1.5-1.3 3.7-2 6.5-2h2v-13h-2c-2.8 0-5 .7-6.5 2z" />
      <path d="M12 6.5v13" />
    </Svg>
  );
}

/** A tour (F38): a winding path from a start to an end point. */
export function TourIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="5.5" cy="5" r="2" />
      <path d="M7.5 5h8a3.5 3.5 0 0 1 0 7h-7a3.5 3.5 0 0 0 0 7H16" />
      <circle cx="18" cy="19" r="2" />
    </Svg>
  );
}

/** A shield with a check (F47): who someone is to the repository a post is about. */
export function MaintainerIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M12 3.5l7 2.6v5.4c0 4.3-2.9 7.6-7 9-4.1-1.4-7-4.7-7-9V6.1z" />
      <path d="M9 12l2.2 2.2L15.2 10" />
    </Svg>
  );
}

export function FolderIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M3.5 7.5A1.5 1.5 0 0 1 5 6h4l2 2h8a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 19 19H5a1.5 1.5 0 0 1-1.5-1.5z" />
    </Svg>
  );
}

/** Stacked cards: the snippet library and collections. */
export function LibraryIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <rect x="4" y="9" width="16" height="11" rx="2" />
      <path d="M6.5 6h11M9 3h6" />
    </Svg>
  );
}

/** Save lines to the library: a card with code brackets. */
export function SaveSnippetIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M6.5 3.5h11a1.5 1.5 0 0 1 1.5 1.5v15.5l-7-4-7 4V5a1.5 1.5 0 0 1 1.5-1.5z" />
      <path d="M10 8.5L8.5 10l1.5 1.5M14 8.5l1.5 1.5-1.5 1.5" />
    </Svg>
  );
}

export function ForkIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="6.5" cy="5" r="2" />
      <circle cx="17.5" cy="5" r="2" />
      <circle cx="12" cy="19" r="2" />
      <path d="M6.5 7v1.5a3 3 0 0 0 3 3h5a3 3 0 0 0 3-3V7M12 11.5V17" />
    </Svg>
  );
}

/** Two ranges of lines, the second being added. */
export function AddRangeIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M4 5h10M4 9h7M4 15h7M4 19h10M18 13v8M14 17h8" />
    </Svg>
  );
}

/** A git branch: two commits on one line and a third branching off. */
export function BranchIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="6.5" cy="5" r="2" />
      <circle cx="6.5" cy="19" r="2" />
      <circle cx="17.5" cy="7" r="2" />
      <path d="M6.5 7v10M17.5 9c0 4-11 3-11 8" />
    </Svg>
  );
}

/** A commit: a dot on a line. */
export function CommitIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="12" cy="12" r="3.25" />
      <path d="M3 12h5.75M15.25 12H21" />
    </Svg>
  );
}

/** A pull request: a branch with an arrow back into the base. */
export function PullRequestIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="6.5" cy="5.5" r="2" />
      <circle cx="6.5" cy="18.5" r="2" />
      <circle cx="17.5" cy="18.5" r="2" />
      <path d="M6.5 7.5v9M17.5 16.5V10a3 3 0 0 0-3-3H11" />
      <path d="m13 4.75-2.25 2.25L13 9.25" />
    </Svg>
  );
}

/** A merge: a branch joining the line it came from. */
export function MergeIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="6.5" cy="5.5" r="2" />
      <circle cx="6.5" cy="18.5" r="2" />
      <circle cx="17.5" cy="12" r="2" />
      <path d="M6.5 7.5v9M6.5 7.5c0 3 3 4.5 9 4.5" />
    </Svg>
  );
}

/** A tag: a release or version. */
export function TagIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M3.5 12.1V5a1.5 1.5 0 0 1 1.5-1.5h7.1a1.5 1.5 0 0 1 1.06.44l7.4 7.4a1.5 1.5 0 0 1 0 2.12l-7.1 7.1a1.5 1.5 0 0 1-2.12 0l-7.4-7.4a1.5 1.5 0 0 1-.44-1.06z" />
      <circle cx="8.25" cy="8.25" r="1.5" />
    </Svg>
  );
}

export function PinIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M9 4h6M10 4v5.5L7 13v1.5h10V13l-3-3.5V4M12 14.5V20" />
    </Svg>
  );
}

export function LinkIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
      <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
    </Svg>
  );
}

/** A building: someone's company, or an organization (F53). */
export function BuildingIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M4.5 20.5v-14l7-3v17M11.5 8.5h8v12M3 20.5h18" />
      <path d="M7.5 9h1M7.5 12.5h1M7.5 16h1M15 12h1.5M15 15.5h1.5" />
    </Svg>
  );
}

/** A map pin: where someone is (F53). */
export function LocationIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" />
      <circle cx="12" cy="10" r="2.3" />
    </Svg>
  );
}

/** Two people: followers on GitHub, an organization's people (F53). */
export function PeopleIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="9" cy="8.5" r="3.2" />
      <path d="M3.5 19.5c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5" />
      <path d="M15.5 5.6a3.2 3.2 0 0 1 0 5.8M17.5 14.8c1.6.7 2.7 2.4 3 4.7" />
    </Svg>
  );
}

/** A clock with a back arrow: a post's earlier versions. */
export function HistoryIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M3.5 12a8.5 8.5 0 1 0 2.5-6" />
      <path d="M3.5 4v4.5H8" />
      <path d="M12 8v4l2.5 2.5" />
    </Svg>
  );
}

export function PencilIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M15.5 5.5l3 3M4.5 19.5l1-4L16 5a1.4 1.4 0 0 1 2 0l1 1a1.4 1.4 0 0 1 0 2L8.5 18.5z" />
    </Svg>
  );
}

export function WrapIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M4 6h16M4 12h13a3 3 0 0 1 0 6h-4M4 18h5" />
      <path d="M15 16l-2 2 2 2" />
    </Svg>
  );
}

export function EmbedIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <rect x="3" y="4.5" width="18" height="15" rx="2.5" />
      <path d="M10 10l-2.5 2.5L10 15M14 10l2.5 2.5L14 15" />
    </Svg>
  );
}

export function FindFileIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M13 3.5H7A2.5 2.5 0 0 0 4.5 6v12A2.5 2.5 0 0 0 7 20.5h4" />
      <path d="M13 3.5 18.5 9v2" />
      <circle cx="16" cy="16" r="3" />
      <path d="m18.2 18.2 2.3 2.3" />
    </Svg>
  );
}

/** An indented list: a file's outline of functions and types. */
export function OutlineIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M4 6h3M10 6h10M7 12h2M12 12h8M7 18h2M12 18h8" />
      <path d="M5.5 8v8.5a1.5 1.5 0 0 0 1.5 1.5" />
    </Svg>
  );
}
