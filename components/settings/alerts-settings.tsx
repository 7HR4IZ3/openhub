"use client";

import { useMutation, useQuery } from "convex/react";
import type { ReactNode } from "react";
import { api } from "@/convex/_generated/api";
import type { AlertKind } from "@/convex/schema";
import { PageHeader } from "@/components/shell/page-header";
import { GitHubLogoIcon } from "@radix-ui/react-icons";
import { BookIcon, ChangeIcon, RepoIcon } from "@/components/ui/action-icons";
import { SwitchRow } from "./profile-settings";

/** Each alert OpenHub can send, in the order Settings lists them. */
const ALERTS: { kind: AlertKind; icon: ReactNode; title: string; text: string }[] = [
  {
    kind: "code_changed",
    icon: <ChangeIcon className="size-[18px]" />,
    title: "Code you saved changed",
    text: "Once a day, your library's snippets are compared with their branch. You hear when lines change, their file is deleted, or the repository is no longer public.",
  },
  {
    kind: "watch",
    icon: <RepoIcon className="size-[18px]" />,
    title: "New posts about repositories you follow",
    text: "At most one alert a day for each repository, counting that day's posts.",
  },
  {
    kind: "digest",
    icon: <BookIcon className="size-[18px]" />,
    title: "Weekly digest",
    text: "On Mondays, the top posts of last week about the repositories, topics and languages you follow.",
  },
  {
    kind: "joined",
    icon: <GitHubLogoIcon className="size-[18px]" />,
    title: "People you follow on GitHub join",
    text: "When someone you follow on GitHub signs up here, unless they chose not to be found that way.",
  },
];

/** Switches for the alerts OpenHub sends on its own, and for hearing that people joined. */
export function AlertsSettings() {
  const alerts = useQuery(api.users.alerts, {});
  const setAlert = useMutation(api.users.setAlert).withOptimisticUpdate((store, { kind, on }) => {
    const now = store.getQuery(api.users.alerts, {});
    if (!now) return;
    const off = now.off.filter((k) => k !== kind);
    store.setQuery(api.users.alerts, {}, { off: on ? off : [...off, kind] });
  });
  return (
    <>
      <PageHeader title="Alerts" back="/notifications" />
      <p className="border-b border-line px-4 py-3 text-[14px] text-ink-2">
        Alerts arrive in Notifications. Reactions, replies, quotes and follows always do.
      </p>
      <ul className="divide-y divide-line px-4">
        {ALERTS.map((a) => (
          <SwitchRow
            key={a.kind}
            id={`alert-${a.kind}`}
            icon={a.icon}
            title={a.title}
            text={a.text}
            checked={alerts ? !alerts.off.includes(a.kind) : true}
            onChange={(on) => void setAlert({ kind: a.kind, on })}
          />
        ))}
      </ul>
    </>
  );
}
