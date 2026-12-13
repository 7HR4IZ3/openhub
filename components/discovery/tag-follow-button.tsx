"use client";

import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import { errorMessage } from "@/components/posts/composer";
import { EyeIcon } from "@/components/ui/action-icons";
import { parseTag } from "@/lib/source";
import { cn, formatCount } from "@/lib/utils";

/**
 * Follow a topic or a language: its posts join your Following feed and rank
 * higher in For you. The same pill as a repository's: an eye and the count.
 */
export function TagFollowButton({ tag, className }: { tag: string; className?: string }) {
  const { isAuthenticated } = useConvexAuth();
  const router = useRouter();
  const pathname = usePathname();
  const status = useQuery(api.tags.followStatus, { tag });
  const follow = useMutation(api.tags.follow);
  const unfollow = useMutation(api.tags.unfollow);
  const [optimistic, setOptimistic] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const on = optimistic ?? status?.viewerFollows ?? false;
  const delta = status && optimistic !== null && optimistic !== status.viewerFollows ? (optimistic ? 1 : -1) : 0;
  const count = (status?.followerCount ?? 0) + delta;
  const name = parseTag(tag)?.name ?? tag;

  return (
    <span className="relative inline-flex">
      <button
        type="button"
        aria-pressed={on}
        aria-label={`${on ? "Unfollow" : "Follow"} ${name}${count > 0 ? `, ${count} following` : ""}`}
        title={on ? "Following" : "Follow"}
        disabled={status === undefined}
        onClick={async () => {
          if (!isAuthenticated) {
            router.push(`/signin?next=${encodeURIComponent(pathname ?? "/")}`);
            return;
          }
          setOptimistic(!on);
          setError(null);
          try {
            if (on) await unfollow({ tag });
            else await follow({ tag });
          } catch (err) {
            setError(errorMessage(err));
          } finally {
            setOptimistic(null);
          }
        }}
        className={cn(
          "inline-flex h-9 min-w-9 items-center justify-center gap-1.5 rounded-full border px-3 text-[13px] font-medium transition-colors disabled:opacity-60",
          on
            ? "border-accent/40 bg-accent-soft text-accent hover:bg-accent-soft/70"
            : "border-line-strong bg-surface hover:bg-sunken",
          className,
        )}
      >
        <EyeIcon active={on} className="size-4" />
        {count > 0 && <span className="tabular-nums">{formatCount(count)}</span>}
      </button>
      {error && (
        <span role="alert" className="absolute top-full right-0 z-10 mt-1 w-56 text-right text-[12px] text-danger">
          {error}
        </span>
      )}
    </span>
  );
}
