"use client";

import { useAction, useConvexAuth } from "convex/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import { errorMessage } from "@/components/posts/composer";
import { SaveSnippetIcon } from "@/components/ui/action-icons";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Saves the selected lines to the library. Only the coordinates are sent:
 * the server fetches the code at the commit. Turns accent once saved.
 */
export function SaveLines({
  owner,
  repo,
  sha,
  refName,
  path,
  start,
  end,
}: {
  owner: string;
  repo: string;
  sha: string;
  refName: string;
  path: string;
  start: number;
  end: number;
}) {
  const { isAuthenticated } = useConvexAuth();
  const save = useAction(api.snippets.save);
  const router = useRouter();
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState<string | null>(null);

  const saved = state === "saved";
  return (
    <>
      {error && (
        <p
          role="alert"
          className="absolute inset-x-0 -top-8 mx-auto w-max max-w-[90vw] truncate rounded-md bg-surface px-2 py-1 text-[12px] text-danger shadow"
        >
          {error}
        </p>
      )}
      <Button
        size="icon"
        variant="ghost"
        className={cn("size-8", saved && "text-accent hover:text-accent")}
        aria-label={saved ? "Saved to your library" : "Save to library"}
        title={saved ? "Saved to your library" : "Save to library"}
        disabled={state === "saving"}
        onClick={async () => {
          if (!isAuthenticated) {
            router.push(`/signin?next=${encodeURIComponent(location.pathname + location.hash)}`);
            return;
          }
          if (saved) return;
          setState("saving");
          setError(null);
          try {
            await save({ ref: { owner, repo, commitSha: sha, ref: refName, path, startLine: start, endLine: end } });
            setState("saved");
          } catch (e) {
            setError(errorMessage(e));
            setState("idle");
          }
        }}
      >
        <SaveSnippetIcon active={saved} />
      </Button>
    </>
  );
}
