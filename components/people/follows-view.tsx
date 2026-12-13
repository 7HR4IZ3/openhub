"use client";

import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { PageHeader } from "@/components/shell/page-header";
import { Tabs } from "@/components/ui/tabs";
import { PeopleList, PeopleSkeleton } from "./people-list";

export function FollowsView({ login, which }: { login: string; which: "followers" | "following" }) {
  const profile = useQuery(api.users.profile, { login });
  const base = `/u/${encodeURIComponent(login)}`;
  return (
    <>
      <PageHeader
        title={profile?.user.name ?? `@${login}`}
        subtitle={profile ? `@${profile.user.login}` : undefined}
        back={base}
      >
        <Tabs
          label="Connections"
          items={[
            { key: "followers", label: "Followers", href: `${base}/followers`, active: which === "followers" },
            { key: "following", label: "Following", href: `${base}/following`, active: which === "following" },
          ]}
        />
      </PageHeader>
      {profile === undefined ? (
        <PeopleSkeleton />
      ) : profile === null ? (
        <p className="px-6 py-16 text-center font-serif text-xl">@{login} isn&apos;t on OpenHub yet.</p>
      ) : (
        <PeopleList key={which} userId={profile.user._id} which={which} />
      )}
    </>
  );
}
