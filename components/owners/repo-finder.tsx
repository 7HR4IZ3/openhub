"use client";

import { MagnifyingGlassIcon } from "@radix-ui/react-icons";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { OWNER_FIND_MIN } from "@/lib/owners";
import { cn } from "@/lib/utils";

/**
 * "Find a repository" on an owner's page (F53). The page re-renders with
 * `?q=` once the text is `OWNER_FIND_MIN` characters and typing pauses for
 * 300ms, since every change costs a GitHub search; clearing it drops `q`.
 */
export function RepoFinder({ initial }: { initial: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [text, setText] = useState(initial);
  const [pending, start] = useTransition();
  const sent = useRef(initial);

  useEffect(() => {
    const q = text.trim();
    const value = q.length >= OWNER_FIND_MIN ? q : "";
    if (value === sent.current) return;
    const timer = setTimeout(() => {
      sent.current = value;
      const next = new URLSearchParams(params);
      next.delete("page");
      if (value) next.set("q", value);
      else next.delete("q");
      const query = next.toString();
      start(() => router.replace(`${pathname}${query ? `?${query}` : ""}`, { scroll: false }));
    }, 300);
    return () => clearTimeout(timer);
  }, [text, params, pathname, router]);

  return (
    <label className="relative block">
      <span className="sr-only">Find a repository</span>
      <MagnifyingGlassIcon
        className={cn(
          "pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3",
          pending && "animate-pulse",
        )}
      />
      <input
        type="search"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Find a repository…"
        maxLength={100}
        autoComplete="off"
        spellCheck={false}
        className="h-10 w-full rounded-full border border-line bg-surface pr-4 pl-9 text-[15px] outline-none placeholder:text-ink-3 focus:border-accent"
      />
    </label>
  );
}
