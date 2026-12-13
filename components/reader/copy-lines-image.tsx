"use client";

import { useState } from "react";
import { CheckIcon, ImageIcon } from "@/components/ui/action-icons";
import { Button } from "@/components/ui/button";
import { codeImageFilename } from "@/lib/code-image";
import { copyImage } from "@/lib/copy-image";
import { cn } from "@/lib/utils";

type State = "idle" | "working" | "copied" | "downloaded" | "failed";

/** The reader's selection toolbar button: copies the selected lines as a picture. */
export function CopyLinesImage({
  owner,
  repo,
  sha,
  path,
  start,
  end,
  className,
}: {
  owner: string;
  repo: string;
  sha: string;
  path: string;
  start: number;
  end: number;
  className?: string;
}) {
  const [state, setState] = useState<State>("idle");
  const done = state === "copied" || state === "downloaded";
  const label =
    state === "failed"
      ? "Couldn't draw these lines"
      : state === "copied"
        ? "Image copied"
        : state === "downloaded"
          ? "Image saved"
          : "Copy as image";
  return (
    <Button
      size="icon"
      variant="ghost"
      aria-label={label}
      title={label}
      disabled={state === "working"}
      onClick={async () => {
        setState("working");
        const q = new URLSearchParams({ owner, repo, sha, path, start: String(start), end: String(end) });
        try {
          setState(await copyImage(`/api/code-image?${q}`, codeImageFilename(path, start, end)));
          setTimeout(() => setState("idle"), 1600);
        } catch {
          setState("failed");
        }
      }}
      className={cn(
        "size-8",
        done && "text-accent hover:text-accent",
        state === "failed" && "text-danger hover:text-danger",
        className,
      )}
    >
      {done ? <CheckIcon active /> : <ImageIcon />}
    </Button>
  );
}
