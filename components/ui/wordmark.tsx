import { cn } from "@/lib/utils";

/**
 * The OpenHub mark: a page of code whose highlighted line becomes a speech
 * bubble. Select lines, then talk about them. The page takes the ink colour,
 * so it is dark on paper and light at night; the highlight stays amber.
 */
export function LogoMark({ size = 22, className }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden className={cn("shrink-0", className)}>
      <rect width="64" height="64" rx="15" fill="currentColor" />
      <rect x="12" y="13" width="26" height="6" rx="3" fill="var(--bg)" fillOpacity=".55" />
      <path d="M10 24.5h37a7.5 7.5 0 0 1 0 15H31l-8.5 8.5v-8.5H10z" fill="#f2c14e" />
      <path d="M10 24.5h4.5v15H10z" fill="#c98a12" />
      <rect x="19" y="29" width="25" height="6" rx="3" fill="#1f1e1c" />
      <rect x="12" y="51" width="16" height="6" rx="3" fill="var(--bg)" fillOpacity=".55" />
    </svg>
  );
}

export function Wordmark({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2 text-ink", className)}>
      <LogoMark />
      {!compact && <span className="font-serif text-[21px] font-semibold tracking-[-0.02em]">OpenHub</span>}
    </span>
  );
}
