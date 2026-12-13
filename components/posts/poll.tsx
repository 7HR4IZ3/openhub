"use client";

import { Cross2Icon, PlusIcon } from "@radix-ui/react-icons";
import { useConvexAuth, useMutation } from "convex/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import type { PostView } from "@/convex/model";
import { CheckIcon } from "@/components/ui/action-icons";
import { MAX_POLL_OPTION_CHARS, MAX_POLL_OPTIONS, MIN_POLL_OPTIONS, POLL_DURATIONS } from "@/lib/source";
import { cn, formatCount } from "@/lib/utils";
import { errorMessage } from "./composer";

export type PollDraft = { options: string[]; duration: number };

export function newPollDraft(): PollDraft {
  return { options: ["", ""], duration: POLL_DURATIONS[1].ms };
}

/** Whether a poll draft can be published: every option filled, short enough, and different. */
export function pollDraftValid(poll: PollDraft): boolean {
  const options = poll.options.map((o) => o.trim().toLowerCase());
  return (
    options.length >= MIN_POLL_OPTIONS &&
    options.length <= MAX_POLL_OPTIONS &&
    options.every((o) => o.length > 0 && o.length <= MAX_POLL_OPTION_CHARS) &&
    new Set(options).size === options.length
  );
}

/** Write's poll: 2–4 option fields and the length, as a row of chips. */
export function PollFields({ poll, onChange }: { poll: PollDraft; onChange: (poll: PollDraft) => void }) {
  const setOption = (i: number, text: string) =>
    onChange({ ...poll, options: poll.options.map((o, j) => (j === i ? text : o)) });
  return (
    <fieldset className="mb-2 rounded-xl border border-line p-3">
      <legend className="sr-only">Poll</legend>
      <ol className="space-y-2">
        {poll.options.map((option, i) => (
          <li key={i} className="flex items-center gap-1">
            <input
              value={option}
              onChange={(e) => setOption(i, e.target.value)}
              maxLength={MAX_POLL_OPTION_CHARS}
              placeholder={`Option ${i + 1}`}
              aria-label={`Option ${i + 1}`}
              className="h-10 min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 text-[15px] placeholder:text-ink-3 focus:border-accent focus:outline-none"
            />
            {poll.options.length > MIN_POLL_OPTIONS && (
              <button
                type="button"
                onClick={() => onChange({ ...poll, options: poll.options.filter((_, j) => j !== i) })}
                aria-label={`Remove option ${i + 1}`}
                title="Remove"
                className="grid size-8 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-sunken hover:text-ink"
              >
                <Cross2Icon />
              </button>
            )}
          </li>
        ))}
      </ol>
      <div className="mt-2 flex items-center gap-2">
        {poll.options.length < MAX_POLL_OPTIONS && (
          <button
            type="button"
            onClick={() => onChange({ ...poll, options: [...poll.options, ""] })}
            aria-label="Add an option"
            title="Add an option"
            className="-ml-1 grid size-8 place-items-center rounded-full text-accent hover:bg-accent/10"
          >
            <PlusIcon />
          </button>
        )}
        <div role="radiogroup" aria-label="Poll length" className="ml-auto flex gap-1">
          {POLL_DURATIONS.map((d) => {
            const on = poll.duration === d.ms;
            return (
              <button
                key={d.ms}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => onChange({ ...poll, duration: d.ms })}
                className={cn(
                  "h-8 rounded-full border px-3 text-[13px] font-medium tabular-nums transition-colors",
                  on ? "border-accent bg-accent/10 text-accent" : "border-line text-ink-3 hover:text-ink",
                )}
              >
                {d.label}
              </button>
            );
          })}
        </div>
      </div>
    </fieldset>
  );
}

function timeLeft(closesAt: number, now: number): string {
  const ms = Math.max(0, closesAt - now);
  const m = Math.ceil(ms / 60_000);
  if (m < 60) return `${m}m left`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h left`;
  return `${Math.round(h / 24)}d left`;
}

/**
 * A post's poll. Before you vote: one outline row per option. Once you've
 * voted, it has closed, or it's yours: bars with percentages, your choice
 * checked and the leader in accent.
 */
export function PollCard({ post, className }: { post: PostView; className?: string }) {
  const poll = post.poll!;
  const router = useRouter();
  const { isAuthenticated } = useConvexAuth();
  const vote = useMutation(api.polls.vote);
  const [now] = useState(() => Date.now());
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const results = poll.options.every((o) => o.votes !== null);
  const top = Math.max(...poll.options.map((o) => o.votes ?? 0));

  async function choose(option: number) {
    if (!isAuthenticated) return router.push(`/signin?next=${encodeURIComponent(`/posts/${post._id}`)}`);
    setPending(true);
    setError(null);
    try {
      await vote({ postId: post._id, option });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className={cn("mt-3", className)}>
      <ul className="space-y-2">
        {poll.options.map((option, i) =>
          results ? (
            <li key={i} className="relative flex h-9 items-center overflow-hidden rounded-lg">
              <span
                aria-hidden
                className={cn(
                  "absolute inset-y-0 left-0 rounded-lg",
                  option.votes === top && top > 0 ? "bg-accent/25" : "bg-line",
                )}
                style={{ width: `${poll.total > 0 ? ((option.votes ?? 0) / poll.total) * 100 : 0}%` }}
              />
              <span
                className={cn(
                  "relative flex min-w-0 flex-1 items-center gap-1.5 px-3 text-[15px]",
                  option.votes === top && top > 0 && "font-semibold",
                )}
              >
                <span className="truncate">{option.text}</span>
                {poll.viewerVote === i && (
                  <>
                    <CheckIcon active className="size-4 shrink-0 text-accent" />
                    <span className="sr-only">Your vote</span>
                  </>
                )}
              </span>
              <span className="relative px-3 text-[14px] text-ink-2 tabular-nums">
                {poll.total > 0 ? Math.round(((option.votes ?? 0) / poll.total) * 100) : 0}%
              </span>
            </li>
          ) : (
            <li key={i}>
              <button
                type="button"
                disabled={pending || poll.closed || post.held}
                onClick={() => void choose(i)}
                className="h-9 w-full truncate rounded-full border border-accent/60 px-4 text-[15px] font-semibold text-accent transition-colors hover:bg-accent/10 disabled:opacity-60"
              >
                {option.text}
              </button>
            </li>
          ),
        )}
      </ul>
      <p className="mt-2 text-[13px] text-ink-3">
        {formatCount(poll.total)} {poll.total === 1 ? "vote" : "votes"} ·{" "}
        {poll.closed ? "Final results" : timeLeft(poll.closesAt, now)}
      </p>
      {error && (
        <p role="alert" className="mt-1 text-[13px] text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/** A poll draft as Write's preview shows it: the option rows, not clickable. */
export function PollPreview({ poll }: { poll: PollDraft }) {
  const label = POLL_DURATIONS.find((d) => d.ms === poll.duration)?.label ?? "";
  return (
    <div className="mt-3">
      <ul className="space-y-2">
        {poll.options.map((option, i) => (
          <li
            key={i}
            className="flex h-9 items-center justify-center truncate rounded-full border border-accent/60 px-4 text-[15px] font-semibold text-accent"
          >
            {option.trim() || `Option ${i + 1}`}
          </li>
        ))}
      </ul>
      <p className="mt-2 text-[13px] text-ink-3">0 votes · {label} left</p>
    </div>
  );
}
