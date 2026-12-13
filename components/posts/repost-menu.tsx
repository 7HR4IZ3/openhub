"use client";

import * as Menu from "@radix-ui/react-dropdown-menu";
import Link from "next/link";
import type { ReactNode } from "react";
import type { PostView } from "@/convex/model";
import { QuoteIcon, RepostIcon } from "@/components/ui/action-icons";
import type { DeferredProps } from "@/components/ui/deferred-menu";

/** Repost or quote: the menu under a post's repost button, loaded when first reached for. */
export default function RepostMenu({
  post,
  reposted,
  onToggle,
  className,
  label,
  content,
  openedAt,
}: {
  post: PostView;
  reposted: boolean;
  onToggle: (next: boolean) => void;
  className: string;
  label: string;
  content: ReactNode;
} & DeferredProps) {
  const item =
    "flex cursor-pointer items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium outline-none data-highlighted:bg-sunken";
  return (
    <Menu.Root defaultOpen={openedAt !== null}>
      <Menu.Trigger className={className} aria-label={label} title="Repost">
        {content}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          align="start"
          sideOffset={2}
          className="z-50 min-w-36 rounded-lg border border-line bg-surface p-1 shadow-[0_8px_30px_rgba(0,0,0,0.08)]"
        >
          <Menu.Item onSelect={() => onToggle(!reposted)} className={item}>
            <RepostIcon className="size-4" /> {reposted ? "Undo repost" : "Repost"}
          </Menu.Item>
          <Menu.Item asChild className={item}>
            <Link href={`/compose?quote=${post._id}`}>
              <QuoteIcon className="size-4" /> Quote
            </Link>
          </Menu.Item>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
