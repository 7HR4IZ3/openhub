import Link from "next/link";
import { ChipPicker } from "@/components/ui/chip-picker";
import { RepoIcon } from "@/components/ui/action-icons";
import { SectionTitle } from "@/components/ui/section-title";
import { getContributions, type GitHubOwner } from "@/lib/github";
import {
  busiestMonth,
  dayLabel,
  layoutCalendar,
  ownerParamString,
  ownerUrl,
  type ContributionDay,
  type OwnerParams,
} from "@/lib/owners";
import { readerTreeUrl } from "@/lib/source";
import { CalendarScroll } from "./calendar-scroll";

const SQUARE = 11;
const GAP = 3;
const DAY_LABELS = ["", "Mon", "", "Wed", "", "Fri", ""];

/**
 * A person's Contributions tab (F53): GitHub's contribution calendar for the
 * last year or a chosen year, then the public repositories they committed
 * to most. Only GitHub's counts are shown, never where private work was.
 */
export async function OwnerContributions({ owner, params }: { owner: GitHubOwner; params: OwnerParams }) {
  const data = await getContributions(owner.login, params.year).catch(() => null);
  if (!data) {
    return (
      <p className="mx-auto max-w-[46ch] px-6 py-14 text-center text-[15px] text-ink-2">
        GitHub only shares contribution calendars with a token. This OpenHub server doesn&apos;t have one, so{" "}
        <a
          href={`https://github.com/${owner.login}`}
          target="_blank"
          rel="noopener noreferrer"
          className="text-accent hover:underline"
        >
          see it on GitHub
        </a>
        .
      </p>
    );
  }
  const layout = layoutCalendar(data.days);
  const period = params.year === null ? "in the last year" : `in ${params.year}`;
  const busiest = busiestMonth(data.days);
  const base = ownerUrl(owner.login);
  const yearHref = (year: number | null) => `${base}${ownerParamString({ tab: "contributions", year })}`;
  const width = layout.weeks.length * (SQUARE + GAP) - GAP;

  return (
    <section aria-label="Contributions" className="pb-6">
      <div className="flex items-center justify-between gap-3 px-4 pt-4 pb-3">
        <h2 className="text-[15px]">
          <span className="font-semibold tabular-nums">{data.total.toLocaleString("en")}</span>{" "}
          {data.total === 1 ? "contribution" : "contributions"} {period}
        </h2>
        {data.years.length > 0 && (
          <ChipPicker
            label="Year"
            active={params.year !== null}
            trigger={params.year ?? "Last year"}
            options={[
              { key: "last", label: "Last year", href: yearHref(null), on: params.year === null },
              ...data.years.map((y) => ({
                key: String(y),
                label: String(y),
                href: yearHref(y),
                on: params.year === y,
              })),
            ]}
          />
        )}
      </div>

      <div className="mx-4 rounded-xl border border-line bg-surface px-3 pt-3 pb-2">
        <p className="sr-only">
          {data.total.toLocaleString("en")} contributions {period}
          {busiest ? `, the most in ${busiest}` : ""}.
        </p>
        <CalendarScroll label={`Contribution calendar ${period}`}>
          <div className="flex w-max gap-2" aria-hidden>
            <div
              className="sticky left-0 z-10 grid shrink-0 bg-surface pt-[18px] pr-1 text-[10px] leading-[11px] text-ink-3"
              style={{ gridTemplateRows: `repeat(7, ${SQUARE}px)`, rowGap: GAP }}
            >
              {DAY_LABELS.map((d, i) => (
                <span key={i}>{d}</span>
              ))}
            </div>
            <div style={{ width }}>
              <div className="relative h-[18px] text-[10px] text-ink-3">
                {layout.months.map((m) => (
                  <span
                    key={`${m.label}-${m.week}`}
                    className="absolute top-0"
                    style={{ left: m.week * (SQUARE + GAP) }}
                  >
                    {m.label}
                  </span>
                ))}
              </div>
              <div
                className="grid grid-flow-col"
                style={{
                  gridTemplateRows: `repeat(7, ${SQUARE}px)`,
                  gridAutoColumns: `${SQUARE}px`,
                  gap: GAP,
                }}
              >
                {layout.weeks.flatMap((week, w) =>
                  week.map((day, d) => (day ? <Square key={day.date} day={day} /> : <span key={`${w}-${d}`} />)),
                )}
              </div>
            </div>
          </div>
        </CalendarScroll>
        <div className="mt-2 flex items-center justify-end gap-1 text-[11px] text-ink-3" aria-hidden>
          Less
          {([0, 1, 2, 3, 4] as const).map((s) => (
            <span key={s} className="cal-day size-[11px] rounded-[2px]" data-step={s} />
          ))}
          More
        </div>
      </div>

      {data.topRepos.length > 0 && (
        <>
          <SectionTitle icon={<RepoIcon className="size-[18px]" />}>Most commits {period}</SectionTitle>
          <ul className="divide-y divide-line border-y border-line">
            {data.topRepos.map((r) => (
              <li key={`${r.owner}/${r.name}`}>
                <Link
                  href={readerTreeUrl(r.owner, r.name)}
                  className="group flex items-center gap-3 px-4 py-3 hover:bg-surface/60"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px]">
                      <span className="text-ink-2">{r.owner}/</span>
                      <span className="font-semibold group-hover:underline">{r.name}</span>
                    </span>
                    {r.description && (
                      <span className="mt-0.5 block truncate text-[13px] text-ink-3">{r.description}</span>
                    )}
                  </span>
                  <span className="shrink-0 text-[13px] text-ink-2 tabular-nums">
                    {r.commits.toLocaleString("en")} {r.commits === 1 ? "commit" : "commits"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function Square({ day }: { day: ContributionDay }) {
  return <span title={dayLabel(day)} className="cal-day rounded-[2px]" data-step={day.step} />;
}
