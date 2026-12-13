"use client";

import * as Menu from "@radix-ui/react-dropdown-menu";
import { DotsHorizontalIcon, Pencil1Icon, PlusIcon, TrashIcon } from "@radix-ui/react-icons";
import { useMutation, useQuery } from "convex/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { MENU_CONTENT, MENU_ITEM } from "@/components/ui/menu";
import { PostList } from "@/components/posts/post-list";
import { NameDialog } from "@/components/ui/name-dialog";
import { CHIP, Chip, ChipRow } from "@/components/ui/chips";
import { MAX_FOLDER_NAME } from "@/lib/source";
import { cn } from "@/lib/utils";

/** Bookmarks: a row of folder chips over the saved posts. */
export function BookmarksView({ folder }: { folder: string | null }) {
  const folders = useQuery(api.bookmarks.folders);
  const router = useRouter();
  const create = useMutation(api.bookmarks.createFolder);
  const [creating, setCreating] = useState(false);
  // A folder that was deleted, or a mistyped link, falls back to All.
  const current = folders?.find((f) => f._id === folder) ?? null;
  const loading = folder !== null && folders === undefined;

  return (
    <>
      <FolderChips
        folders={folders ?? []}
        current={loading ? undefined : (current?._id ?? null)}
        onCreate={() => setCreating(true)}
        menu={current && <FolderMenu folderId={current._id} name={current.name} />}
      />
      <NameDialog
        title="New folder"
        action="Create"
        maxLength={MAX_FOLDER_NAME}
        open={creating}
        onClose={() => setCreating(false)}
        onSave={async (name) => {
          const id = await create({ name });
          router.replace(`/bookmarks?folder=${id}`, { scroll: false });
        }}
      />
      {loading ? null : current ? (
        <PostList
          key={current._id}
          source={{ kind: "folder", folderId: current._id }}
          empty={
            <div className="px-6 py-16 text-center">
              <p className="font-serif text-xl">Nothing in {current.name} yet</p>
              <p className="mx-auto mt-2 max-w-[40ch] text-sm text-ink-2">
                Open the menu on a saved post and move it here.
              </p>
            </div>
          }
        />
      ) : (
        <PostList
          source={{ kind: "bookmarks" }}
          empty={
            <div className="px-6 py-16 text-center">
              <p className="font-serif text-xl">Save posts for later</p>
              <p className="mx-auto mt-2 max-w-[40ch] text-sm text-ink-2">
                Tap the bookmark on any post to keep it here. Nobody else sees what you save.
              </p>
            </div>
          }
        />
      )}
    </>
  );
}

/** All, each folder with its count, and + for a new one. Scrolls sideways on phones. */
export function FolderChips({
  folders,
  current,
  onCreate,
  menu,
}: {
  folders: { _id: Id<"bookmarkFolders">; name: string; count: number }[];
  /** `undefined` while the open folder is still loading. */
  current: Id<"bookmarkFolders"> | null | undefined;
  onCreate: () => void;
  menu?: React.ReactNode;
}) {
  return (
    <ChipRow end={menu}>
      <Chip href="/bookmarks" active={current === null}>
        All
      </Chip>
      {folders.map((f) => (
        <Chip key={f._id} href={`/bookmarks?folder=${f._id}`} active={current === f._id}>
          {f.name}
          <span className="text-ink-3 tabular-nums">{f.count}</span>
        </Chip>
      ))}
      <button
        type="button"
        onClick={onCreate}
        aria-label="New folder"
        className={cn(CHIP, "border-dashed border-line-strong px-2 text-ink-3 hover:bg-sunken hover:text-ink")}
      >
        <PlusIcon />
      </button>
    </ChipRow>
  );
}

/** Rename or delete the open folder. Deleting keeps its bookmarks. */
function FolderMenu({ folderId, name }: { folderId: Id<"bookmarkFolders">; name: string }) {
  const rename = useMutation(api.bookmarks.renameFolder);
  const remove = useMutation(api.bookmarks.deleteFolder);
  const router = useRouter();
  const [renaming, setRenaming] = useState(false);
  return (
    <>
      <Menu.Root>
        <Menu.Trigger
          aria-label={`${name} options`}
          className="shrink-0 rounded-full p-1.5 text-ink-3 hover:bg-sunken hover:text-ink"
        >
          <DotsHorizontalIcon />
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Content align="end" sideOffset={4} className={MENU_CONTENT}>
            <Menu.Item onSelect={() => setRenaming(true)} className={MENU_ITEM}>
              <Pencil1Icon /> Rename folder
            </Menu.Item>
            <Menu.Item
              onSelect={async () => {
                if (!window.confirm(`Delete ${name}? Its posts stay in your bookmarks.`)) return;
                await remove({ folderId });
                router.replace("/bookmarks", { scroll: false });
              }}
              className={cn(MENU_ITEM, "text-danger")}
            >
              <TrashIcon /> Delete folder
            </Menu.Item>
          </Menu.Content>
        </Menu.Portal>
      </Menu.Root>
      <NameDialog
        key={name}
        title="Rename folder"
        action="Save"
        initial={name}
        maxLength={MAX_FOLDER_NAME}
        open={renaming}
        onClose={() => setRenaming(false)}
        onSave={async (next) => {
          await rename({ folderId, name: next });
        }}
      />
    </>
  );
}
