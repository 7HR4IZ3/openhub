"use client";

import * as Menu from "@radix-ui/react-dropdown-menu";
import { PlusIcon } from "@radix-ui/react-icons";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { CheckIcon } from "@/components/ui/action-icons";
import { MENU_ITEM } from "@/components/ui/menu";
import { cn } from "@/lib/utils";

export type FolderChoice = { _id: Id<"bookmarkFolders">; name: string };

/** "Move to folder" in a saved post's menu. Loads only once the submenu opens. */
export function FolderChoices({ postId, onNew }: { postId: Id<"posts">; onNew: () => void }) {
  const folders = useQuery(api.bookmarks.folders);
  const current = useQuery(api.bookmarks.folderOf, { postId });
  const move = useMutation(api.bookmarks.move);
  if (folders === undefined || current === undefined) {
    return <div className="h-9 w-40 animate-pulse rounded-md bg-sunken" aria-hidden />;
  }
  return (
    <FolderChoiceList
      folders={folders}
      current={current}
      onPick={(folderId) => void move({ postId, folderId: folderId === current ? null : folderId })}
      onNew={onNew}
    />
  );
}

/** The folders, the post's own one checked (picking it again takes the post out), then New folder. */
export function FolderChoiceList({
  folders,
  current,
  onPick,
  onNew,
}: {
  folders: FolderChoice[];
  current: Id<"bookmarkFolders"> | null;
  onPick: (folderId: Id<"bookmarkFolders">) => void;
  onNew: () => void;
}) {
  return (
    <div className="max-h-72 overflow-y-auto">
      {folders.map((f) => (
        <Menu.Item
          key={f._id}
          onSelect={() => onPick(f._id)}
          className={cn(MENU_ITEM, f._id === current && "text-accent")}
        >
          <span className="max-w-48 truncate">{f.name}</span>
          {f._id === current && <CheckIcon className="ml-auto size-[15px]" aria-label="In this folder" />}
        </Menu.Item>
      ))}
      {folders.length > 0 && <Menu.Separator className="my-1 h-px bg-line" />}
      <Menu.Item onSelect={onNew} className={MENU_ITEM}>
        <PlusIcon /> New folder
      </Menu.Item>
    </div>
  );
}
