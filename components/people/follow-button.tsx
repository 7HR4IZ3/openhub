"use client";

import { useConvexAuth, useMutation } from "convex/react";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { errorMessage } from "@/components/posts/composer";
import { cn } from "@/lib/utils";

/** Follow / Following. Hovering "Following" offers "Unfollow". */
export function FollowButton({
  userId,
  following,
  login,
  size = "sm",
  className,
}: {
  userId: Id<"users">;
  following: boolean;
  login: string;
  size?: "sm" | "md";
  className?: string;
}) {
  const { isAuthenticated } = useConvexAuth();
  const router = useRouter();
  const pathname = usePathname();
  const follow = useMutation(api.social.follow);
  const unfollow = useMutation(api.social.unfollow);
  const [optimistic, setOptimistic] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const on = optimistic ?? following;

  return (
    <span className="inline-flex flex-col items-end">
      <Button
        size={size}
        variant={on ? "outline" : "primary"}
        aria-pressed={on}
        aria-label={on ? `Unfollow @${login}` : `Follow @${login}`}
        className={cn("group min-w-[104px] rounded-full", on && "hover:border-danger/40 hover:bg-danger/5 hover:text-danger", className)}
        onClick={async (e) => {
          e.stopPropagation();
          if (!isAuthenticated) {
            router.push(`/signin?next=${encodeURIComponent(pathname ?? "/")}`);
            return;
          }
          setOptimistic(!on);
          setError(null);
          try {
            if (on) await unfollow({ userId });
            else await follow({ userId });
          } catch (err) {
            setError(errorMessage(err));
          } finally {
            setOptimistic(null);
          }
        }}
      >
        {on ? (
          <>
            <span className="group-hover:hidden">Following</span>
            <span className="hidden group-hover:inline">Unfollow</span>
          </>
        ) : (
          "Follow"
        )}
      </Button>
      {error && (
        <span role="alert" className="mt-1 max-w-48 text-right text-[12px] text-danger">
          {error}
        </span>
      )}
    </span>
  );
}
