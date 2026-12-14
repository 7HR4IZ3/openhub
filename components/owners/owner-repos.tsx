import { fetchQuery } from "convex/nextjs";
import { StarIcon } from "@radix-ui/react-icons";
import Link from "next/link";
import { api } from "@/convex/_generated/api";
import { GitHubErrorNote } from "@/components/discovery/github-error";
import { RepoRow } from "@/components/discovery/repo-row";
import { ClockIcon, CodeIcon } from "@/components/ui/action-icons";
import { ChipPicker } from "@/components/ui/chip-picker";
import { CHIP, ChipRow } from "@/components/ui/chips";
import { listOwnerRepos, ownerRepos, type GitHubOwner, type RepoSummary } from "@/lib/github";
import {
  OWNER_MAX_PAGES,
  OWNER_REPO_SORTS,
  OWNER_REPO_TYPES,
  ownerLanguages,
  ownerParamString,
  ownerUrl,
  type OwnerParams,
} from "@/lib/owners";
import { repoKey } from "@/lib/source";
import { cn } from "@/lib/utils";
import { RepoFinder } from "./repo-finder";

/** OpenHub post counts for a page of repositories; none if Convex can't be reached. */
async function discussion(repos: RepoSummary[]): Promise<Map<string, number>> {
  if (repos.length === 0) return new Map();
  const counts = await fetchQuery(api.repos.discussed, {
    repoKeys: repos.map((r) => repoKey(r.owner, r.name)),
  }).catch(() => []);
  return new Map(counts.map((c) => [c.repoKey, c.posts]));
}

/**
 * An owner's Repositories tab (F53): the finder, filters for type, language
 * and order, then 30 repositories a step with "Show more". Filters are links,
 * so the tab stays a server render.
 */
export async function OwnerRepos({ owner, params }: { owner: GitHubOwner; params: OwnerParams }) {
  const base = ownerUrl(owner.login);
  const href = (patch: Partial<OwnerParams>) =>
    `${base}${ownerParamString({ ...params, tab: "repositories", page: 1, ...patch })}`;

  let list: { repos: RepoSummary[]; more: boolean } | null = null;
  let error: unknown = null;
  try {
    list = await ownerRepos(owner, params);
  } catch (e) {
    error = e;
  }
  // The language menu comes from the owner's 100 most recently pushed repositories.
  const languages: string[] = await listOwnerRepos(owner, "pushed", 1)
    .then((r) => ownerLanguages(r.repos))
    .catch(() => []);
  if (params.lang && !languages.includes(params.lang)) languages.push(params.lang);
  const posts = list ? await discussion(list.repos) : new Map<string, number>();
  const typeLabel = OWNER_REPO_TYPES.find((t) => t.key === params.type)!.label;
  const sortLabel = OWNER_REPO_SORTS.find((s) => s.key === params.sort)!.label;
  const filtered = params.type !== "all" || params.lang !== null || params.q !== null;

  return (
    <section aria-label="Repositories">
      <div className="px-4 pt-3">
        <RepoFinder initial={params.q ?? ""} />
      </div>
      <ChipRow>
        <ChipPicker
          label="Type"
          active={params.type !== "all"}
          trigger={params.type === "all" ? "Type" : typeLabel}
          options={OWNER_REPO_TYPES.map((t) => ({
            key: t.key,
            label: t.label,
            href: href({ type: t.key }),
            on: params.type === t.key,
          }))}
        />
        <ChipPicker
          label="Language"
          active={params.lang !== null}
          trigger={
            <>
              <CodeIcon className="size-3.5" />
              {params.lang ?? "Language"}
            </>
          }
          options={[
            { key: "any", label: "Any language", href: href({ lang: null }), on: params.lang === null },
            ...languages.map((l) => ({ key: l, label: l, href: href({ lang: l }), on: params.lang === l })),
          ]}
        />
        <ChipPicker
          label="Order"
          active={params.sort !== "pushed"}
          trigger={
            <>
              {params.sort === "stars" ? <StarIcon className="size-3.5" /> : <ClockIcon className="size-3.5" />}
              {sortLabel}
            </>
          }
          options={OWNER_REPO_SORTS.map((s) => ({
            key: s.key,
            label: s.label,
            href: href({ sort: s.key }),
            on: params.sort === s.key,
          }))}
        />
      </ChipRow>

      {error ? (
        <GitHubErrorNote error={error} />
      ) : list && list.repos.length === 0 ? (
        <p className="px-6 py-14 text-center text-[15px] text-ink-2">
          {filtered
            ? "No repositories match. Try another filter."
            : `${owner.name ?? owner.login} has no public repositories yet.`}
        </p>
      ) : (
        list && (
          <>
            <ul className="divide-y divide-line border-b border-line">
              {list.repos.map((r) => (
                <li key={r.fullName}>
                  <RepoRow repo={r} inOwner posts={posts.get(repoKey(r.owner, r.name)) ?? 0} />
                </li>
              ))}
            </ul>
            {list.more && params.page < OWNER_MAX_PAGES && (
              <div className="flex justify-center px-4 py-5">
                <Link
                  href={href({ page: params.page + 1 })}
                  replace
                  scroll={false}
                  className={cn(CHIP, "h-9 border-line-strong px-4 font-medium text-ink hover:bg-sunken")}
                >
                  Show more
                </Link>
              </div>
            )}
            {list.more && params.page >= OWNER_MAX_PAGES && (
              <p className="px-6 py-5 text-center text-[13px] text-ink-3">
                That&apos;s 300. To go further, find a repository by name.
              </p>
            )}
          </>
        )
      )}
    </section>
  );
}
