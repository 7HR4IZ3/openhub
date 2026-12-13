"use client";

import { EyeNoneIcon, EyeOpenIcon, StarIcon } from "@radix-ui/react-icons";
import { useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { api } from "@/convex/_generated/api";
import type { FunctionReturnType } from "convex/server";
import { Avatar } from "@/components/ui/avatar";
import { BookIcon, ChevronDownIcon } from "@/components/ui/action-icons";
import { SectionTitle } from "@/components/ui/section-title";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCount } from "@/lib/utils";

type Pick = FunctionReturnType<typeof api.picks.list>[number];

const REASON_LABEL: Record<string, string> = {
  small: "small",
  tests: "tests",
  readme: "README",
  license: "license",
  active: "active",
};

/**
 * "Good first reads" (F40): small, tidy public repositories picked daily.
 * On Explore the first few lead to `/explore/reads`, which lists them all
 * and can narrow them to one language. Admins can hide a pick.
 */
export function ReadablePicks({
  language = null,
  limit,
  more = false,
  title = true,
}: {
  language?: string | null;
  limit?: number;
  /** Show a link to the full list under the rows. */
  more?: boolean;
  title?: boolean;
}) {
  // With `more`, all of them are read so the link can say how many are left.
  const all = useQuery(api.picks.list, { language, limit: more ? undefined : limit });
  const viewer = useQuery(api.users.viewer, {});
  const admin = viewer?.role === "admin";

  if (all === undefined) {
    return (
      <div className="space-y-3 border-b border-line px-4 py-5" aria-hidden>
        {title && <Skeleton className="h-5 w-36" />}
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
    );
  }
  if (all.length === 0 && !language) return null;
  const picks = limit ? all.slice(0, limit) : all;
  const rest = all.length - picks.length;

  return (
    <section aria-labelledby={title ? "good-first-reads" : undefined} className="border-b border-line">
      {title && (
        <SectionTitle id="good-first-reads" icon={<BookIcon className="size-[18px]" />}>
          Good first reads
        </SectionTitle>
      )}
      {picks.length === 0 ? (
        <p className="px-4 py-12 text-center text-sm text-ink-2">No picks for {language} today.</p>
      ) : (
        <ul className="divide-y divide-line">
          {picks.map((p) => (
            <li key={p.repoKey}>
              <PickRow pick={p} admin={admin} />
            </li>
          ))}
        </ul>
      )}
      {more && rest > 0 && (
        <Link
          href="/explore/reads"
          className="flex w-full items-center justify-center gap-1 border-t border-line py-3 text-[14px] font-medium text-accent hover:bg-sunken/60"
          aria-label={`${rest} more good first reads`}
        >
          {formatCount(rest)}
          <ChevronDownIcon className="size-[18px] -rotate-90" />
        </Link>
      )}
    </section>
  );
}

function PickRow({ pick, admin }: { pick: Pick; admin: boolean }) {
  const hide = useMutation(api.picks.hide);
  return (
    <div className="group relative flex items-start gap-2 px-4 py-4 hover:bg-surface/60">
      <Link href={`/repos/${pick.owner}/${pick.repo}`} className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <Avatar src={pick.ownerAvatar} name={pick.owner} size={20} className="rounded-md" />
          <span className="min-w-0 truncate text-[14px]">
            <span className="text-ink-2">{pick.owner}/</span>
            <span className="font-semibold group-hover:underline">{pick.repo}</span>
          </span>
        </div>
        {pick.description && <p className="mt-1.5 line-clamp-2 text-[14px] text-ink-2">{pick.description}</p>}
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12px] text-ink-3">
          <span className="inline-flex items-center gap-1">
            <StarIcon /> {formatCount(pick.stars)}
          </span>
          <span>{pick.language}</span>
          <ul className="flex flex-wrap gap-1" aria-label="Why it's a good read">
            {pick.reasons.map((r) => (
              <li
                key={r}
                className="rounded-md border border-line bg-sunken px-1.5 py-px font-mono text-[11px] leading-[18px] text-ink-2"
              >
                {REASON_LABEL[r] ?? r}
              </li>
            ))}
          </ul>
        </div>
      </Link>
      {admin && (
        <button
          type="button"
          onClick={() => void hide({ repoKey: pick.repoKey, hidden: true })}
          className="shrink-0 rounded-full p-2 text-ink-3 hover:bg-sunken hover:text-ink"
          aria-label={`Hide ${pick.owner}/${pick.repo} from picks`}
          title="Hide from picks"
        >
          <EyeNoneIcon />
        </button>
      )}
    </div>
  );
}

/** Admins only: hidden picks, each with a way back in. */
export function HiddenPicks() {
  const hidden = useQuery(api.picks.hiddenPicks, {});
  const hide = useMutation(api.picks.hide);
  if (!hidden || hidden.length === 0) return null;
  return (
    <section aria-labelledby="hidden-picks" className="border-b border-line pb-2">
      <SectionTitle id="hidden-picks" icon={<EyeNoneIcon className="size-[18px]" />}>
        Hidden
      </SectionTitle>
      <ul>
        {hidden.map((p) => (
          <li key={p.repoKey} className="flex items-center gap-3 px-4 py-2 text-[14px]">
            <span className="min-w-0 flex-1 truncate">
              <span className="text-ink-2">{p.owner}/</span>
              <span className="font-semibold">{p.repo}</span>
            </span>
            <button
              type="button"
              onClick={() => void hide({ repoKey: p.repoKey, hidden: false })}
              className="shrink-0 rounded-full p-2 text-ink-3 hover:bg-sunken hover:text-ink"
              aria-label={`Show ${p.owner}/${p.repo} in picks again`}
              title="Show again"
            >
              <EyeOpenIcon />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
