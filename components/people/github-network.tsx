"use client";

import { Cross2Icon, GitHubLogoIcon } from "@radix-ui/react-icons";
import { useAction, useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { api } from "@/convex/_generated/api";
import { errorMessage } from "@/components/posts/composer";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { RepoIcon } from "@/components/ui/action-icons";
import { followAllLabel } from "@/lib/github-network";

/** Rows shown before "Show all". */
const FIRST = 5;

/**
 * "People you follow on GitHub are here" (F55): the members the viewer
 * follows on GitHub, and the repositories they starred that are discussed
 * here (8.2), each ticked, to follow in one go. Before GitHub was read it
 * offers to look. Nothing once dismissed or when nothing is left.
 */
export function GitHubNetworkCard() {
  const card = useQuery(api.network.card, {});
  const scan = useAction(api.network.scan);
  const followAll = useMutation(api.network.followAll);
  const followRepos = useMutation(api.network.followRepos);
  const dismiss = useMutation(api.network.dismiss);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!card) return null;
  const looking = !card.checked;
  const empty = card.people.length === 0 && card.repos.length === 0;
  if (!looking && empty && note === null) return null;

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const title = looking
    ? "Find people you follow on GitHub"
    : card.people.length > 0
      ? "People you follow on GitHub are here"
      : card.repos.length > 0
        ? "Repositories you starred are discussed here"
        : "From GitHub";
  const line = looking
    ? "OpenHub reads who you follow and what you starred on GitHub, and shows what is here. Nothing is followed until you choose."
    : "Untick anything you'd rather not follow here.";

  return (
    <section aria-labelledby="github-network" className="border-b border-line px-4 py-4">
      <div className="flex items-start gap-3">
        <GitHubLogoIcon className="mt-0.5 size-[18px] shrink-0 text-ink-2" />
        <div className="min-w-0 flex-1">
          <h2 id="github-network" className="font-serif text-[17px] leading-snug font-semibold tracking-tight">
            {title}
          </h2>
          <p className="mt-0.5 text-[14px] leading-snug text-ink-2">{note ?? line}</p>
        </div>
        <button
          type="button"
          onClick={() => void dismiss({})}
          aria-label="Close"
          title="Close"
          className="-mt-1 -mr-1.5 grid size-8 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-sunken hover:text-ink"
        >
          <Cross2Icon />
        </button>
      </div>

      {looking && (
        <Actions error={error}>
          <Button
            size="sm"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                const { matched } = await scan({});
                if (matched === 0) {
                  setNote("None of the people you follow on GitHub are here yet. You'll hear when they join.");
                }
              })
            }
          >
            {busy ? "Looking…" : "Find people"}
          </Button>
        </Actions>
      )}

      {card.people.length > 0 && (
        <PickList
          label="People"
          items={card.people.map(({ user }) => ({
            key: user._id,
            href: `/u/${user.login}`,
            icon: <Avatar src={user.avatarUrl} name={user.login} size={32} />,
            title: user.name ?? user.login,
            detail: `@${user.login}`,
          }))}
          busy={busy}
          error={card.repos.length === 0 ? error : null}
          button={(n) => followAllLabel(n)}
          onFollow={(keys) =>
            run(async () => {
              const ids = card.people.filter((p) => keys.includes(p.user._id)).map((p) => p.user._id);
              const n = await followAll({ userIds: ids });
              setNote(`Following ${n} ${n === 1 ? "person" : "people"} from GitHub.`);
            })
          }
        />
      )}

      {card.repos.length > 0 && (
        <>
          {card.people.length > 0 && (
            <h3 className="mt-4 ml-[30px] text-[14px] font-semibold">Repositories you starred, discussed here</h3>
          )}
          <PickList
            label="Repositories"
            items={card.repos.map((r) => {
              const name = `${r.owner}/${r.repo}`;
              return {
                key: name,
                href: `/repos/${name}`,
                icon: (
                  <span className="grid size-8 place-items-center rounded-lg border border-line text-ink-2">
                    <RepoIcon className="size-4" />
                  </span>
                ),
                title: name,
                mono: true,
                detail: `${r.followerCount} ${r.followerCount === 1 ? "follower" : "followers"} here`,
              };
            })}
            busy={busy}
            error={error}
            button={(n) => (n === 0 ? "Follow" : `Follow ${n} ${n === 1 ? "repository" : "repositories"}`)}
            onFollow={(names) =>
              run(async () => {
                const n = await followRepos({ names });
                setNote(`Following ${n} ${n === 1 ? "repository" : "repositories"} you starred.`);
              })
            }
          />
        </>
      )}
    </section>
  );
}

type Item = { key: string; href: string; icon: ReactNode; title: string; detail: string; mono?: boolean };

/** A list of ticked rows, five at first, and a button that follows the ticked ones. */
function PickList({
  label,
  items,
  busy,
  error,
  button,
  onFollow,
}: {
  label: string;
  items: Item[];
  busy: boolean;
  error: string | null;
  button: (count: number) => string;
  onFollow: (keys: string[]) => Promise<void>;
}) {
  const [unticked, setUnticked] = useState<Set<string>>(new Set());
  const [all, setAll] = useState(false);
  const picked = items.filter((i) => !unticked.has(i.key)).map((i) => i.key);
  const shown = all ? items : items.slice(0, FIRST);
  return (
    <>
      <ul aria-label={label} className="mt-2 ml-[30px]">
        {shown.map((item) => {
          const id = `gh-${label}-${item.key}`;
          const on = !unticked.has(item.key);
          return (
            <li key={item.key} className="flex items-center gap-3 py-1.5">
              <input
                id={id}
                type="checkbox"
                checked={on}
                onChange={() =>
                  setUnticked((s) => {
                    const next = new Set(s);
                    if (on) next.add(item.key);
                    else next.delete(item.key);
                    return next;
                  })
                }
                className="size-[18px] shrink-0 cursor-pointer accent-accent"
              />
              <Link href={item.href} className="shrink-0" tabIndex={-1} aria-hidden="true">
                {item.icon}
              </Link>
              <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer">
                <span className={`block truncate font-semibold ${item.mono ? "font-mono text-[14px]" : "text-[15px]"}`}>
                  {item.title}
                </span>
                <span className="block truncate text-[13px] text-ink-3">{item.detail}</span>
              </label>
            </li>
          );
        })}
      </ul>
      {items.length > FIRST && (
        <button
          type="button"
          onClick={() => setAll((a) => !a)}
          className="mt-1 ml-[30px] text-[14px] text-accent hover:underline"
        >
          {all ? "Show fewer" : `Show all ${items.length}`}
        </button>
      )}
      <Actions error={error}>
        <Button size="sm" onClick={() => void onFollow(picked)} disabled={busy || picked.length === 0}>
          {button(picked.length)}
        </Button>
      </Actions>
    </>
  );
}

function Actions({ error, children }: { error: string | null; children: ReactNode }) {
  return (
    <div className="mt-3 ml-[30px] flex flex-wrap items-center gap-3">
      {children}
      {error && (
        <p role="alert" className="text-[13px] text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
