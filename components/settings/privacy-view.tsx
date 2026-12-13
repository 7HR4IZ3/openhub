"use client";

import { ShowMore } from "@/components/ui/show-more";
import { Cross2Icon } from "@radix-ui/react-icons";
import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import Link from "next/link";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import type { PublicUser } from "@/convex/model";
import type { MuteKind } from "@/convex/schema";
import { errorMessage } from "@/components/posts/composer";
import { GitHubTokenPanel } from "@/components/settings/github-token";
import { PeopleSkeleton } from "@/components/people/people-list";
import { PageHeader } from "@/components/shell/page-header";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Tabs } from "@/components/ui/tabs";
import { MAX_MUTE_WORD_CHARS, readerTreeUrl } from "@/lib/source";

type Tab = "blocked" | MuteKind | "github";
const PAGE = 40;

const TABS: { key: Tab; label: string }[] = [
  { key: "blocked", label: "Blocked" },
  { key: "user", label: "Muted" },
  // Short enough that all five tabs fit a phone.
  { key: "repo", label: "Repos" },
  { key: "word", label: "Words" },
  { key: "github", label: "GitHub" },
];

/** Who you block, and the accounts, repositories and words you mute. */
export function PrivacyView() {
  const [tab, setTab] = useState<Tab>("blocked");
  const github = useQuery(api.githubTokens.status, {});
  // The GitHub tab only exists where the deployment keeps people's tokens.
  const tabs = github?.enabled ? TABS : TABS.filter((t) => t.key !== "github");
  return (
    <>
      <PageHeader title="Privacy" back="/">
        <Tabs
          label="Privacy lists"
          items={tabs.map((t) => ({
            key: t.key,
            label: t.label,
            active: tab === t.key,
            onSelect: () => setTab(t.key),
          }))}
        />
      </PageHeader>
      <p className="border-b border-line px-4 py-3 text-[14px] text-ink-2">{INTRO[tab]}</p>
      {tab === "blocked" ? (
        <BlockedList />
      ) : tab === "github" ? (
        github && <GitHubTokenPanel connected={github.connected} />
      ) : (
        <MuteList key={tab} kind={tab} />
      )}
    </>
  );
}

const INTRO: Record<Tab, string> = {
  blocked:
    "You and the people you block don't see each other's posts, and can't follow, reply to, quote or mention each other.",
  user: "Posts and reposts by muted accounts stay out of your feeds and notifications. Their profiles still show them.",
  repo: "Posts about muted repositories stay out of your feeds. The repository's own discussion still shows them.",
  word: "Posts that contain a muted word or phrase, as a whole word in any case, stay out of your feeds and notifications.",
  github:
    "OpenHub can make your GitHub requests with your own GitHub token, so you get GitHub's limits rather than a share of OpenHub's. It reads public data and your profile only, never your repositories, and is removed when you sign out.",
};

function BlockedList() {
  const { results, status, loadMore } = usePaginatedQuery(api.privacy.blocked, {}, { initialNumItems: PAGE });
  const unblock = useMutation(api.privacy.unblock);
  if (status === "LoadingFirstPage") return <PeopleSkeleton />;
  if (results.length === 0) return <Empty text="You haven't blocked anyone." />;
  return (
    <List more={status === "CanLoadMore" ? () => loadMore(PAGE) : null}>
      {results.map((user) => (
        <PersonRow key={user._id} user={user}>
          <Button
            variant="outline"
            size="sm"
            className="rounded-full"
            onClick={() => void unblock({ userId: user._id })}
          >
            Unblock
          </Button>
        </PersonRow>
      ))}
    </List>
  );
}

function MuteList({ kind }: { kind: MuteKind }) {
  const { results, status, loadMore } = usePaginatedQuery(api.privacy.mutes, { kind }, { initialNumItems: PAGE });
  const unmute = useMutation(api.privacy.unmute);
  const remove = (muteId: Id<"mutes">) => void unmute({ muteId });
  return (
    <>
      {kind === "word" && <AddWord />}
      {status === "LoadingFirstPage" ? (
        <PeopleSkeleton />
      ) : results.length === 0 ? (
        <Empty
          text={
            kind === "user"
              ? "You haven't muted anyone."
              : kind === "repo"
                ? "No muted repositories."
                : "No muted words."
          }
        />
      ) : (
        <List more={status === "CanLoadMore" ? () => loadMore(PAGE) : null}>
          {results.map((m) =>
            m.user ? (
              <PersonRow key={m._id} user={m.user}>
                <Button variant="outline" size="sm" className="rounded-full" onClick={() => remove(m._id)}>
                  Unmute
                </Button>
              </PersonRow>
            ) : (
              <li key={m._id} className="flex items-center gap-3 border-b border-line px-4 py-2.5">
                {kind === "repo" ? (
                  <Link
                    href={readerTreeUrl(...(m.label.split("/") as [string, string]))}
                    className="min-w-0 flex-1 truncate font-mono text-[14px] hover:underline"
                  >
                    {m.label}
                  </Link>
                ) : (
                  <span className="min-w-0 flex-1 truncate text-[15px]">{m.label}</span>
                )}
                <button
                  type="button"
                  onClick={() => remove(m._id)}
                  className="flex size-9 items-center justify-center rounded-full text-ink-3 hover:bg-sunken hover:text-ink"
                  aria-label={`Unmute ${m.label}`}
                  title="Unmute"
                >
                  <Cross2Icon />
                </button>
              </li>
            ),
          )}
        </List>
      )}
    </>
  );
}

function AddWord() {
  const muteWord = useMutation(api.privacy.muteWord);
  const [word, setWord] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  return (
    <form
      className="border-b border-line px-4 py-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!word.trim() || pending) return;
        setPending(true);
        setError(null);
        try {
          await muteWord({ word });
          setWord("");
        } catch (err) {
          setError(errorMessage(err));
        } finally {
          setPending(false);
        }
      }}
    >
      <div className="flex gap-2">
        <label htmlFor="mute-word" className="sr-only">
          Word or phrase to mute
        </label>
        <input
          id="mute-word"
          value={word}
          onChange={(e) => setWord(e.target.value)}
          maxLength={MAX_MUTE_WORD_CHARS}
          placeholder="Word or phrase"
          autoComplete="off"
          className="h-10 min-w-0 flex-1 rounded-md border border-line bg-surface px-3 text-[16px] placeholder:text-ink-3 focus:border-line-strong focus:outline-none sm:text-[14px]"
        />
        <Button type="submit" disabled={!word.trim() || pending} className="h-10">
          Mute
        </Button>
      </div>
      {error && (
        <p role="alert" className="mt-1.5 text-[13px] text-danger">
          {error}
        </p>
      )}
    </form>
  );
}

function PersonRow({ user, children }: { user: PublicUser; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-3 border-b border-line px-4 py-3">
      <Link href={`/u/${user.login}`} className="flex min-w-0 flex-1 items-center gap-3">
        <Avatar src={user.avatarUrl} name={user.login} size={40} />
        <span className="min-w-0">
          <span className="block truncate text-[15px] font-semibold">{user.name ?? user.login}</span>
          <span className="block truncate text-[14px] text-ink-3">@{user.login}</span>
        </span>
      </Link>
      {children}
    </li>
  );
}

function List({ children, more }: { children: React.ReactNode; more: (() => void) | null }) {
  return (
    <>
      <ul>{children}</ul>
      {more && <ShowMore onClick={more} />}
    </>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="px-4 py-12 text-center text-sm text-ink-3">{text}</p>;
}
