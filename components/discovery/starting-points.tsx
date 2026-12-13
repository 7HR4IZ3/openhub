import Link from "next/link";
import { HashIcon } from "@/components/ui/action-icons";
import { SectionTitle } from "@/components/ui/section-title";
import { cn } from "@/lib/utils";

/** Repository searches to start from, as mono pills. */
export const STARTING_POINTS = [
  "language:rust stars:>5000",
  "topic:compiler",
  "topic:database stars:>2000",
  "language:go topic:cli",
  "topic:game-engine",
  "language:python topic:machine-learning",
];

function Pill({ query }: { query: string }) {
  return (
    <Link
      href={`/explore?q=${encodeURIComponent(query)}`}
      className="shrink-0 rounded-full border border-line px-3 py-1.5 font-mono text-[12px] text-ink-2 transition-colors hover:border-accent hover:text-accent"
    >
      {query}
    </Link>
  );
}

/**
 * "Start here" on Explore. In the page it is one sideways row on phones and
 * wraps from 640px; from 1024px it moves to the right rail (`rail`), which
 * the page would otherwise leave empty.
 */
export function StartingPoints({ rail = false, className }: { rail?: boolean; className?: string }) {
  if (rail) {
    return (
      <section aria-labelledby="starting-points-rail">
        <h2
          id="starting-points-rail"
          className="mb-2 flex items-center gap-2 font-serif text-[19px] font-semibold tracking-tight"
        >
          <HashIcon className="size-[18px] text-accent" />
          Start here
        </h2>
        <div className="flex flex-wrap gap-2">
          {STARTING_POINTS.map((s) => (
            <Pill key={s} query={s} />
          ))}
        </div>
      </section>
    );
  }
  return (
    <section aria-label="Starting points" className={cn("border-b border-line", className)}>
      <SectionTitle icon={<HashIcon className="size-[18px]" />}>Start here</SectionTitle>
      <div className="no-scrollbar flex gap-2 overflow-x-auto px-4 pb-4 sm:flex-wrap">
        {STARTING_POINTS.map((s) => (
          <Pill key={s} query={s} />
        ))}
      </div>
    </section>
  );
}
