"use client";

import { useState } from "react";
import { CheckIcon, EmbedIcon } from "@/components/ui/action-icons";
import { badgeMarkdown } from "@/lib/badge";

/**
 * "README badge" in a repository's header (F55, 8.3): copies the Markdown
 * for the "Discuss on OpenHub" badge, pointing at this site.
 */
export function BadgeCopy({ owner, repo }: { owner: string; repo: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(badgeMarkdown(window.location.origin, owner, repo));
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        } catch {
          setCopied(false);
        }
      }}
      title="Copy the Markdown for a “Discuss on OpenHub” badge"
      className="flex min-h-6 items-center gap-1 hover:text-accent"
    >
      {copied ? <CheckIcon className="size-[14px] text-accent" /> : <EmbedIcon className="size-[14px]" />}
      <span aria-live="polite">{copied ? "Copied" : "README badge"}</span>
    </button>
  );
}
