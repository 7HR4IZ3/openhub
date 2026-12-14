"use client";

import { Cross2Icon, StarIcon } from "@radix-ui/react-icons";
import Link from "next/link";
import { BookIcon, ClockIcon, CodeIcon, ReplyIcon } from "@/components/ui/action-icons";
import { CHIP, CHIP_OFF, Chip, ChipRow } from "@/components/ui/chips";
import { ChipPicker } from "@/components/ui/chip-picker";
import {
  FILTER_LANGUAGES,
  PICK_LANGUAGES,
  STAR_FILTERS,
  repoFilterParams,
  type RepoFilters as Filters,
  type RepoSort,
  type StarFilter,
} from "@/lib/source";
import { cn } from "@/lib/utils";

const SORTS: { key: RepoSort; label: string }[] = [
  { key: "best", label: "Best match" },
  { key: "stars", label: "Most stars" },
  { key: "updated", label: "Recently updated" },
];

/**
 * Explore's repository filters (F37), under the result tabs: language,
 * stars, active in the last 30 days, discussed on OpenHub, and the order.
 * Each is a link, so the filters live in the URL and the page stays a
 * server render.
 */
export function RepoFilters({ q, filters }: { q: string; filters: Filters }) {
  const href = (patch: Partial<Filters>) =>
    `/explore?${new URLSearchParams({ q, tab: "repos", ...repoFilterParams({ ...filters, ...patch }) })}`;
  const any = filters.lang || filters.stars || filters.active || filters.discussed || filters.sort !== "best";
  const sortLabel = SORTS.find((s) => s.key === filters.sort)!.label;

  return (
    <ChipRow
      end={
        any ? (
          <Link
            href={href({ lang: null, stars: null, active: false, discussed: false, sort: "best" })}
            replace
            scroll={false}
            aria-label="Clear filters"
            className="shrink-0 rounded-full p-2 text-ink-3 hover:bg-sunken hover:text-ink"
          >
            <Cross2Icon />
          </Link>
        ) : null
      }
    >
      <ChipPicker
        label="Language"
        active={!!filters.lang}
        trigger={
          <>
            <CodeIcon className="size-3.5" />
            {filters.lang ?? "Language"}
          </>
        }
        options={[
          { key: "any", label: "Any language", href: href({ lang: null }), on: !filters.lang },
          ...FILTER_LANGUAGES.map((l) => ({ key: l, label: l, href: href({ lang: l }), on: filters.lang === l })),
          ...(filters.lang && !FILTER_LANGUAGES.includes(filters.lang)
            ? [{ key: filters.lang, label: filters.lang, href: href({}), on: true }]
            : []),
        ]}
      />
      <ChipPicker
        label="Stars"
        active={!!filters.stars}
        trigger={
          <>
            <StarIcon className="size-3.5" />
            {filters.stars ? `${filters.stars}+` : "Stars"}
          </>
        }
        options={[
          { key: "any", label: "Any", href: href({ stars: null }), on: !filters.stars },
          ...(Object.keys(STAR_FILTERS) as StarFilter[]).map((s) => ({
            key: s,
            label: `${s}+ stars`,
            href: href({ stars: s }),
            on: filters.stars === s,
          })),
        ]}
      />
      <Chip href={href({ active: !filters.active })} active={filters.active}>
        <ClockIcon className="size-3.5" />
        Active
      </Chip>
      <Chip href={href({ discussed: !filters.discussed })} active={filters.discussed}>
        <ReplyIcon className="size-3.5" />
        Discussed
      </Chip>
      <ChipPicker
        label="Order"
        active={filters.sort !== "best"}
        trigger={sortLabel}
        options={SORTS.map((s) => ({
          key: s.key,
          label: s.label,
          href: href({ sort: s.key }),
          on: filters.sort === s.key,
        }))}
      />
      {/* Not a search filter: the day's readable picks, in the chosen language when there are some. */}
      <Link
        href={`/explore/reads${filters.lang && PICK_LANGUAGES.includes(filters.lang) ? `?lang=${encodeURIComponent(filters.lang)}` : ""}`}
        className={cn(CHIP, CHIP_OFF)}
      >
        <BookIcon className="size-3.5" />
        Good first read
      </Link>
    </ChipRow>
  );
}
