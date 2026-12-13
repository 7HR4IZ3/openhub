"use client";

import * as Menu from "@radix-ui/react-dropdown-menu";
import { ChevronRightIcon, PlusIcon } from "@radix-ui/react-icons";
import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { CheckIcon, LibraryIcon } from "@/components/ui/action-icons";
import { MENU_CONTENT, MENU_ITEM } from "@/components/ui/menu";
import { cn } from "@/lib/utils";
import { CollectionDialog } from "./collection-dialog";

export type ItemRef = { kind: "snippet"; id: Id<"snippets"> } | { kind: "post"; id: Id<"posts"> };

/**
 * "Add to collection" in a snippet's or post's menu: a submenu of your
 * collections (those holding it checked) and New collection. Render
 * `dialog` outside the menu, which closes when New collection opens it.
 */
export function useAddToCollection(item: ItemRef, onBeforeDialog?: () => void) {
  const [creating, setCreating] = useState(false);
  const add = useMutation(api.collections.addItem);
  const submenu = (
    <Menu.Sub>
      <Menu.SubTrigger className={MENU_ITEM}>
        <LibraryIcon className="size-[15px]" /> Add to collection
        <ChevronRightIcon className="ml-auto text-ink-3" />
      </Menu.SubTrigger>
      <Menu.Portal>
        <Menu.SubContent sideOffset={4} collisionPadding={8} className={MENU_CONTENT}>
          <Choices
            item={item}
            onNew={() => {
              onBeforeDialog?.();
              setCreating(true);
            }}
          />
        </Menu.SubContent>
      </Menu.Portal>
    </Menu.Sub>
  );
  const dialog = creating ? (
    <CollectionDialog
      open
      editing={null}
      onClose={() => setCreating(false)}
      onCreated={async (c) => {
        await add({ collectionId: c._id, item });
      }}
    />
  ) : null;
  return { submenu, dialog };
}

function Choices({ item, onNew }: { item: ItemRef; onNew: () => void }) {
  const mine = useQuery(api.collections.mine, { itemId: item.id });
  const add = useMutation(api.collections.addItem);
  if (mine === undefined) return <div className="h-9 w-40 animate-pulse rounded-md bg-sunken" aria-hidden />;
  return <ChoiceList collections={mine} onPick={(id) => void add({ collectionId: id, item })} onNew={onNew} />;
}

export function ChoiceList({
  collections,
  onPick,
  onNew,
}: {
  collections: { _id: Id<"collections">; title: string; contains: boolean }[];
  onPick: (id: Id<"collections">) => void;
  onNew: () => void;
}) {
  return (
    <div className="max-h-72 overflow-y-auto">
      {collections.map((c) => (
        <Menu.Item
          key={c._id}
          disabled={c.contains}
          onSelect={() => onPick(c._id)}
          className={cn(MENU_ITEM, c.contains && "cursor-default text-accent")}
        >
          <span className="max-w-52 truncate">{c.title}</span>
          {c.contains && <CheckIcon className="ml-auto size-[15px]" aria-label="Already in it" />}
        </Menu.Item>
      ))}
      {collections.length > 0 && <Menu.Separator className="my-1 h-px bg-line" />}
      <Menu.Item onSelect={onNew} className={MENU_ITEM}>
        <PlusIcon /> New collection
      </Menu.Item>
    </div>
  );
}
