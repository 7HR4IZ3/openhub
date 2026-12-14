"use client";

import { Cross2Icon, GitHubLogoIcon } from "@radix-ui/react-icons";
import { useAction, useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { errorMessage } from "@/components/posts/composer";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { followAllLabel } from "@/lib/github-network";

/** People shown before "Show all". */
const FIRST = 5;

/**
 * "People you follow on GitHub are here" (F55): the members the viewer
 * follows on GitHub, each ticked, to follow in one go. Before GitHub was
 * read it offers to look. Nothing once dismissed or when no one is left.
 */
export function GitHubNetworkCard() {
  const card = useQuery(api.network.card, {});
  const scan = useAction(api.network.scan);
  const followAll = useMutation(api.network.followAll);
  const dismiss = useMutation(api.network.dismiss);
  const [unticked, setUnticked] = useState<Set<Id<"users">>>(new Set());
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!card) return null;
  const looking = !card.checked;
  if (!looking && card.people.length === 0 && note === null) return null;

  const picked = card.people.filter((p) => !unticked.has(p.user._id)).map((p) => p.user._id);
  const shown = all ? card.people : card.people.slice(0, FIRST);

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

  const find = () =>
    run(async () => {
      const { matched } = await scan({});
      if (matched === 0) setNote("None of the people you follow on GitHub are here yet. You'll hear when they join.");
    });
  const follow = () =>
    run(async () => {
      const n = await followAll({ userIds: picked });
      setNote(`Following ${n} ${n === 1 ? "person" : "people"} from GitHub.`);
    });

  return (
    <section aria-labelledby="github-network" className="border-b border-line px-4 py-4">
      <div className="flex items-start gap-3">
        <GitHubLogoIcon className="mt-0.5 size-[18px] shrink-0 text-ink-2" />
        <div className="min-w-0 flex-1">
          <h2 id="github-network" className="font-serif text-[17px] leading-snug font-semibold tracking-tight">
            {looking
              ? "Find people you follow on GitHub"
              : note && card.people.length === 0
                ? "People from GitHub"
                : "People you follow on GitHub are here"}
          </h2>
          <p className="mt-0.5 text-[14px] leading-snug text-ink-2">
            {note ??
              (looking
                ? "OpenHub reads who you follow on GitHub and shows who is here. Nothing is followed until you choose."
                : "Untick anyone you'd rather not follow here.")}
          </p>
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

      {!looking && card.people.length > 0 && (
        <>
          <ul className="mt-2 ml-[30px]">
            {shown.map(({ user }) => {
              const id = `gh-${user._id}`;
              const on = !unticked.has(user._id);
              return (
                <li key={user._id} className="flex items-center gap-3 py-1.5">
                  <input
                    id={id}
                    type="checkbox"
                    checked={on}
                    onChange={() =>
                      setUnticked((s) => {
                        const next = new Set(s);
                        if (on) next.add(user._id);
                        else next.delete(user._id);
                        return next;
                      })
                    }
                    className="size-[18px] shrink-0 cursor-pointer accent-accent"
                  />
                  <Link href={`/u/${user.login}`} className="shrink-0" tabIndex={-1}>
                    <Avatar src={user.avatarUrl} name={user.login} size={32} />
                  </Link>
                  <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer">
                    <span className="block truncate text-[15px] font-semibold">{user.name ?? user.login}</span>
                    <span className="block truncate text-[13px] text-ink-3">@{user.login}</span>
                  </label>
                </li>
              );
            })}
          </ul>
          {card.people.length > FIRST && (
            <button
              type="button"
              onClick={() => setAll((a) => !a)}
              className="mt-1 ml-[30px] text-[14px] text-accent hover:underline"
            >
              {all ? "Show fewer" : `Show all ${card.people.length}`}
            </button>
          )}
        </>
      )}

      {(looking || card.people.length > 0) && (
        <div className="mt-3 ml-[30px] flex flex-wrap items-center gap-3">
          {looking ? (
            <Button size="sm" onClick={() => void find()} disabled={busy}>
              {busy ? "Looking…" : "Find people"}
            </Button>
          ) : (
            <Button size="sm" onClick={() => void follow()} disabled={busy || picked.length === 0}>
              {followAllLabel(picked.length)}
            </Button>
          )}
          {error && (
            <p role="alert" className="text-[13px] text-danger">
              {error}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
