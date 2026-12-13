import { cn } from "@/lib/utils";

/** The OpenHub mark: an open bracket that doubles as a speech mark. */
export function Wordmark({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2 text-ink", className)}>
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden className="shrink-0">
        <rect x="1" y="1" width="22" height="22" rx="6" fill="currentColor" />
        <path
          d="M10 7.5 6.5 12l3.5 4.5M14 7.5l3.5 4.5-3.5 4.5"
          fill="none"
          stroke="var(--bg)"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {!compact && (
        <span className="font-serif text-[21px] font-semibold tracking-[-0.02em]">OpenHub</span>
      )}
    </span>
  );
}
