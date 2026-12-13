"use client";

import * as Menu from "@radix-ui/react-dropdown-menu";
import { CheckIcon, Cross2Icon, StarIcon } from "@radix-ui/react-icons";
import Link from "next/link";
import { BookIcon, ChevronDownIcon, ClockIcon, CodeIcon, ReplyIcon } from "@/components/ui/action-icons";
import { CHIP, Chip, ChipRow } from "@/components/ui/chips";
import { MENU_CONTENT, MENU_ITEM } from "@/components/ui/menu";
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

const ON = "border-accent bg-accent-soft font-medium text-accent";
const OFF = "border-line text-ink-2 hover:bg-sunken hover:text-ink data-[state=open]:bg-sunken";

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
      <Picker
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
      <Picker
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
      <Picker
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
        className={cn(CHIP, OFF)}
      >
        <BookIcon className="size-3.5" />
        Good first read
      </Link>
    </ChipRow>
  );
}

function Picker({
  label,
  active,
  trigger,
  options,
}: {
  label: string;
  active: boolean;
  trigger: React.ReactNode;
  options: { key: string; label: string; href: string; on: boolean }[];
}) {
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger aria-label={label} className={cn(CHIP, active ? ON : OFF)}>
        {trigger}
        <ChevronDownIcon className="size-3.5 opacity-70" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          align="start"
          sideOffset={4}
          collisionPadding={8}
          className={cn(
            MENU_CONTENT,
            "max-h-[min(360px,var(--radix-dropdown-menu-content-available-height))] overflow-y-auto",
          )}
        >
          {options.map((o) => (
            <Menu.Item key={o.key} asChild className={cn(MENU_ITEM, o.on && "text-accent")}>
              <Link href={o.href} replace scroll={false}>
                <span className="flex-1">{o.label}</span>
                {o.on && <CheckIcon />}
              </Link>
            </Menu.Item>
          ))}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
