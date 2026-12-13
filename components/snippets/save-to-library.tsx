"use client";

import * as Menu from "@radix-ui/react-dropdown-menu";
import { ChevronRightIcon } from "@radix-ui/react-icons";
import { useMutation } from "convex/react";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import type { PostView } from "@/convex/model";
import { errorMessage } from "@/components/posts/composer";
import { CheckIcon, SaveSnippetIcon } from "@/components/ui/action-icons";
import { MENU_CONTENT, MENU_ITEM } from "@/components/ui/menu";
import { formatLineLabel } from "@/lib/source";
import { cn } from "@/lib/utils";

/**
 * "Save to library" in a post's menu: one item, or a submenu with one item
 * per file when the post quotes several. The menu stays open so the item
 * can say it worked.
 */
export function SaveToLibrary({ post }: { post: PostView }) {
  if (post.sources.length === 0) return null;
  if (post.sources.length === 1) {
    return (
      <SaveItem postId={post._id} index={0}>
        Save to library
      </SaveItem>
    );
  }
  return (
    <Menu.Sub>
      <Menu.SubTrigger className={MENU_ITEM}>
        <SaveSnippetIcon className="size-[15px]" /> Save to library
        <ChevronRightIcon className="ml-auto text-ink-3" />
      </Menu.SubTrigger>
      <Menu.Portal>
        <Menu.SubContent sideOffset={4} collisionPadding={8} className={MENU_CONTENT}>
          {post.sources.map((s, i) => (
            <SaveItem key={i} postId={post._id} index={i} icon={false}>
              <span className="max-w-44 truncate font-mono text-[12px]">{s.path.split("/").pop()}</span>
              <span className="text-[12px] text-ink-3">{formatLineLabel({ start: s.startLine, end: s.endLine })}</span>
            </SaveItem>
          ))}
        </Menu.SubContent>
      </Menu.Portal>
    </Menu.Sub>
  );
}

function SaveItem({
  postId,
  index,
  icon = true,
  children,
}: {
  postId: PostView["_id"];
  index: number;
  icon?: boolean;
  children: React.ReactNode;
}) {
  const fork = useMutation(api.snippets.fork);
  const [state, setState] = useState<"idle" | "saving" | "saved" | string>("idle");
  const saved = state === "saved";
  const failed = state !== "idle" && state !== "saving" && !saved;
  return (
    <Menu.Item
      onSelect={async (e) => {
        e.preventDefault();
        if (state === "saving" || saved) return;
        setState("saving");
        try {
          await fork({ postId, sourceIndex: index });
          setState("saved");
        } catch (err) {
          setState(errorMessage(err));
        }
      }}
      className={cn(MENU_ITEM, saved && "text-accent", failed && "text-danger")}
    >
      {icon && <SaveSnippetIcon active={saved} className="size-[15px]" />}
      {failed ? <span className="max-w-56">{state}</span> : saved && icon ? "Saved to library" : children}
      {saved && <CheckIcon className="ml-auto size-[15px]" />}
    </Menu.Item>
  );
}
