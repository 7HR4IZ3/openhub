import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { GitHubErrorNote } from "@/components/discovery/github-error";
import { OwnerActivity } from "@/components/owners/owner-activity";
import { OwnerContributions } from "@/components/owners/owner-contributions";
import { OwnerOnOpenHub } from "@/components/owners/owner-on-openhub";
import { OwnerPeople } from "@/components/owners/owner-people";
import { OwnerHeader } from "@/components/owners/owner-header";
import { OwnerOverview } from "@/components/owners/owner-overview";
import { OwnerRepos } from "@/components/owners/owner-repos";
import { Tabs } from "@/components/ui/tabs";
import { getOwner, GitHubError, hasSponsors } from "@/lib/github";
import {
  isGitHubLogin,
  OWNER_TAB_LABELS,
  ownerParamString,
  ownerTabs,
  ownerUrl,
  parseOwnerParams,
  type OwnerTab,
} from "@/lib/owners";

type Props = {
  params: Promise<{ owner: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const loadOwner = cache(getOwner);

const DEFAULT_TAB: OwnerTab = "overview";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { owner } = await params;
  if (!isGitHubLogin(owner)) return { title: "Not found" };
  const who = await loadOwner(owner).catch(() => null);
  if (!who) return { title: owner };
  return {
    title: who.name ? `${who.name} (${who.login})` : who.login,
    description: who.bio ?? `${who.login}'s public repositories on GitHub, read on OpenHub.`,
  };
}

/** `/repos/<owner>`: any GitHub user or organization, as the public sees it (F53). */
export default async function OwnerPage({ params, searchParams }: Props) {
  const { owner: login } = await params;
  if (!isGitHubLogin(login)) notFound();
  let owner;
  // Asked alongside the profile; false whenever GitHub can't say.
  const sponsorable = hasSponsors(login);
  try {
    owner = await loadOwner(login);
  } catch (e) {
    if (e instanceof GitHubError && e.kind === "not_found") notFound();
    return <GitHubErrorNote error={e} />;
  }
  const p = parseOwnerParams(await searchParams);
  const tabs = ownerTabs(owner.kind);
  const tab = p.tab && tabs.includes(p.tab) ? p.tab : DEFAULT_TAB;
  const base = ownerUrl(owner.login);

  return (
    <div className="mx-auto w-full max-w-[1012px]">
      <OwnerHeader owner={owner} sponsorable={await sponsorable} />
      <Tabs
        label={owner.login}
        className="border-b border-line"
        items={tabs.map((t) => ({
          key: t,
          label: OWNER_TAB_LABELS[t],
          active: t === tab,
          href: `${base}${t === DEFAULT_TAB ? "" : ownerParamString({ tab: t })}`,
        }))}
      />
      {tab === "overview" && <OwnerOverview owner={owner} />}
      {tab === "repositories" && <OwnerRepos owner={owner} params={p} />}
      {tab === "contributions" && <OwnerContributions owner={owner} params={p} />}
      {tab === "activity" && <OwnerActivity owner={owner} />}
      {tab === "people" && <OwnerPeople owner={owner} params={p} />}
      {tab === "openhub" && <OwnerOnOpenHub owner={owner.login} name={owner.name ?? owner.login} />}
    </div>
  );
}
