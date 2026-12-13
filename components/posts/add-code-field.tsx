"use client";

import { PlusIcon } from "@radix-ui/react-icons";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";

/** A GitHub link to lines, added to a post or a poll option by the Write page. */
export function AddCodeField({ onAdd, onCancel }: { onAdd: (link: string) => void; onCancel: () => void }) {
  const [link, setLink] = useState("");
  const id = useId();
  return (
    <div className="mb-1 flex gap-2">
      <label htmlFor={id} className="sr-only">
        GitHub link to lines
      </label>
      <input
        id={id}
        type="url"
        autoFocus
        value={link}
        onChange={(e) => setLink(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") onCancel();
          if (e.key === "Enter") {
            e.preventDefault();
            if (link.trim()) onAdd(link.trim());
          }
        }}
        placeholder="https://github.com/owner/repo/blob/main/file.ts#L10-L24"
        className="h-9 min-w-0 flex-1 rounded-md border border-line bg-surface px-3 font-mono text-[16px] placeholder:text-ink-3 focus:border-line-strong focus:outline-none sm:text-[13px]"
      />
      <Button
        type="button"
        size="icon"
        variant="outline"
        className="size-9"
        disabled={!link.trim()}
        onClick={() => onAdd(link.trim())}
        aria-label="Add"
        title="Add"
      >
        <PlusIcon />
      </Button>
    </div>
  );
}
