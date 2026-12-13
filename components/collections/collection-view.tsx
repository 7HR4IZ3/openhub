"use client";

import * as Menu from "@radix-ui/react-dropdown-menu";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  DotsHorizontalIcon,
  DragHandleDots2Icon,
  ExclamationTriangleIcon,
  LockClosedIcon,
  Pencil1Icon,
  TrashIcon,
} from "@radix-ui/react-icons";
import { useConvexAuth, useMutation, usePaginatedQuery, useQuery } from "convex/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import type { CollectionView as Collection, ItemView } from "@/convex/collections";
import { ReportDialog } from "@/components/moderation/report-dialog";
import { autoGrow, errorMessage, Remaining } from "@/components/posts/composer";
import { PostBody } from "@/components/posts/post-body";
import { PostCard } from "@/components/posts/post-card";
import { PostSkeletons } from "@/components/posts/post-list";
import { SourceCard } from "@/components/posts/source-card";
import { PageHeader } from "@/components/shell/page-header";
import { CreditLine } from "@/components/snippets/snippet-card";
import { SaveSnippetIcon } from "@/components/ui/action-icons";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { MENU_CONTENT, MENU_ITEM } from "@/components/ui/menu";
import { MAX_ITEM_NOTE } from "@/lib/source";
import { cn } from "@/lib/utils";
import { CollectionDialog } from "./collection-dialog";

const PAGE = 50;

/** `/u/<login>/c/<slug>`: a collection's title, description and items in order. */
export function CollectionPage({ login, slug }: { login: string; slug: string }) {
  const collection = useQuery(api.collections.get, { login, slug });
  return (
    <>
      <PageHeader
        title="Collection"
        subtitle={`@${collection?.owner.login ?? login}`}
        back={`/u/${encodeURIComponent(login)}/collections`}
        actions={collection && <CollectionMenu collection={collection} />}
      />
      {collection === undefined ? (
        <PostSkeletons count={2} />
      ) : collection === null ? (
        <div className="px-6 py-16 text-center">
          <p className="font-serif text-xl">This collection isn&apos;t available</p>
          <p className="mx-auto mt-2 max-w-[40ch] text-sm text-ink-2">It may be private, or it was deleted.</p>
        </div>
      ) : (
        <CollectionBody collection={collection} />
      )}
    </>
  );
}

export function CollectionHeader({ collection }: { collection: Collection }) {
  const c = collection;
  return (
    <section className="border-b border-line px-4 pt-5 pb-4">
      {c.removed && (
        <p className="mb-3 rounded-md bg-danger/10 px-3 py-2 text-[14px] text-danger">
          Removed by moderators. Only you can see it.
        </p>
      )}
      {c.held && !c.removed && (
        <p className="mb-3 rounded-md bg-sunken px-3 py-2 text-[14px] text-ink-2">
          Waiting for a moderator because of its links. Only you can see it until then.
        </p>
      )}
      <h2 className="font-serif text-[28px] leading-tight font-semibold tracking-tight text-balance">{c.title}</h2>
      <p className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[14px] text-ink-3">
        <Link href={`/u/${c.owner.login}`} className="flex items-center gap-1.5 text-ink hover:underline">
          <Avatar src={c.owner.avatarUrl} name={c.owner.login} size={20} />
          <span className="font-medium">{c.owner.name ?? c.owner.login}</span>
        </Link>
        <span aria-hidden>·</span>
        <span className="tabular-nums">
          {c.itemCount} {c.itemCount === 1 ? "item" : "items"}
        </span>
        {c.visibility === "private" && (
          <>
            <span aria-hidden>·</span>
            <span className="flex items-center gap-1">
              <LockClosedIcon /> Private
            </span>
          </>
        )}
      </p>
      {c.description && <PostBody text={c.description} className="mt-3 text-[17px]" />}
    </section>
  );
}

function CollectionBody({ collection }: { collection: Collection }) {
  const { results, status, loadMore } = usePaginatedQuery(
    api.collections.items,
    { collectionId: collection._id },
    { initialNumItems: PAGE },
  );
  return (
    <>
      <CollectionHeader collection={collection} />
      {status === "LoadingFirstPage" ? (
        <PostSkeletons count={2} />
      ) : results.length === 0 ? (
        <p className="px-6 py-14 text-center text-sm text-ink-2">
          {collection.viewerIsOwner
            ? "Add snippets from your library, or posts, from their “…” menus."
            : "Nothing here yet."}
        </p>
      ) : (
        <ItemList items={results} owner={collection.viewerIsOwner} />
      )}
      {status === "CanLoadMore" && (
        <div className="flex justify-center py-4">
          <Button variant="ghost" size="sm" onClick={() => loadMore(PAGE)}>
            Show more
          </Button>
        </div>
      )}
    </>
  );
}

/** The items; the owner can reorder them with Move up/down, or by dragging the handle on desktop. */
export function ItemList({ items, owner }: { items: ItemView[]; owner: boolean }) {
  const move = useMutation(api.collections.moveItem);
  const [dragging, setDragging] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  // Where an item lands: before the target when moving up, after it when moving down.
  const beforeFor = (from: number, to: number) => (from < to ? (items[to + 1]?._id ?? null) : items[to]!._id);
  return (
    <ol>
      {items.map((item, i) => (
        <li
          key={item._id}
          onDragOver={(e) => {
            if (dragging === null) return;
            e.preventDefault();
            setOver(i);
          }}
          onDrop={(e) => {
            e.preventDefault();
            if (dragging !== null && dragging !== i) {
              void move({ itemId: items[dragging]!._id, beforeId: beforeFor(dragging, i) });
            }
            setDragging(null);
            setOver(null);
          }}
          className={cn(
            "border-b border-line transition-colors",
            over === i && dragging !== null && dragging !== i && "bg-accent-soft/40",
            dragging === i && "opacity-50",
          )}
        >
          <Item
            item={item}
            index={i}
            owner={owner}
            onMoveUp={i > 0 ? () => void move({ itemId: item._id, beforeId: items[i - 1]!._id }) : null}
            onMoveDown={
              i < items.length - 1 ? () => void move({ itemId: item._id, beforeId: items[i + 2]?._id ?? null }) : null
            }
            onDragStart={() => setDragging(i)}
            onDragEnd={() => {
              setDragging(null);
              setOver(null);
            }}
          />
        </li>
      ))}
    </ol>
  );
}

function Item({
  item,
  index,
  owner,
  onMoveUp,
  onMoveDown,
  onDragStart,
  onDragEnd,
}: {
  item: ItemView;
  index: number;
  owner: boolean;
  onMoveUp: (() => void) | null;
  onMoveDown: (() => void) | null;
  onDragStart: () => void;
  onDragEnd: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const { entry } = item;
  return (
    <div>
      <div className="flex min-h-10 items-center gap-1.5 px-4 pt-2 text-[13px] text-ink-3">
        <span className="font-mono tabular-nums">{index + 1}.</span>
        {entry.kind === "snippet" && entry.credit && <CreditLine credit={entry.credit} />}
        <div className="ml-auto flex items-center">
          {owner ? (
            <>
              <span
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.effectAllowed = "move";
                  e.dataTransfer.setData("text/plain", item._id);
                  onDragStart();
                }}
                onDragEnd={onDragEnd}
                title="Drag to reorder"
                aria-hidden
                className="hidden cursor-grab rounded-full p-1.5 text-ink-3 hover:bg-sunken hover:text-ink active:cursor-grabbing md:block"
              >
                <DragHandleDots2Icon />
              </span>
              <ItemMenu itemId={item._id} onMoveUp={onMoveUp} onMoveDown={onMoveDown} onEdit={() => setEditing(true)} />
            </>
          ) : (
            entry.kind === "snippet" && <ForkButton itemId={item._id} />
          )}
        </div>
      </div>
      {editing ? (
        <ItemNoteEditor item={item} onDone={() => setEditing(false)} />
      ) : (
        item.note && <PostBody text={item.note} className="px-4 pb-1 text-[17px]" />
      )}
      {entry.kind === "snippet" ? (
        <div className="px-4 pt-2 pb-4">
          <SourceCard source={entry.source} />
        </div>
      ) : entry.kind === "post" ? (
        <div className="[&>article]:border-b-0">
          <PostCard post={entry.post} />
        </div>
      ) : (
        <p className="mx-4 mt-2 mb-4 rounded-md bg-sunken px-3 py-2.5 text-[14px] text-ink-2">
          This post is unavailable.
        </p>
      )}
    </div>
  );
}

/** Save someone else's collected snippet to your own library, credited. */
function ForkButton({ itemId }: { itemId: Id<"collectionItems"> }) {
  const { isAuthenticated } = useConvexAuth();
  const fork = useMutation(api.snippets.forkItem);
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState<string | null>(null);
  if (!isAuthenticated) return null;
  const saved = state === "saved";
  return (
    <>
      {error && <span className="mr-2 text-danger">{error}</span>}
      <button
        type="button"
        disabled={state === "saving"}
        onClick={async () => {
          if (saved) return;
          setState("saving");
          setError(null);
          try {
            await fork({ itemId });
            setState("saved");
          } catch (e) {
            setError(errorMessage(e));
            setState("idle");
          }
        }}
        aria-label={saved ? "Saved to your library" : "Save to your library"}
        title={saved ? "Saved to your library" : "Save to your library"}
        className={cn("rounded-full p-1.5 text-ink-3 hover:bg-accent-soft hover:text-accent", saved && "text-accent")}
      >
        <SaveSnippetIcon active={saved} className="size-[17px]" />
      </button>
    </>
  );
}

function ItemMenu({
  itemId,
  onMoveUp,
  onMoveDown,
  onEdit,
}: {
  itemId: Id<"collectionItems">;
  onMoveUp: (() => void) | null;
  onMoveDown: (() => void) | null;
  onEdit: () => void;
}) {
  const remove = useMutation(api.collections.removeItem);
  return (
    <Menu.Root>
      <Menu.Trigger aria-label="Item options" className="rounded-full p-1.5 text-ink-3 hover:bg-sunken hover:text-ink">
        <DotsHorizontalIcon />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content align="end" sideOffset={4} className={MENU_CONTENT}>
          {onMoveUp && (
            <Menu.Item onSelect={onMoveUp} className={MENU_ITEM}>
              <ArrowUpIcon /> Move up
            </Menu.Item>
          )}
          {onMoveDown && (
            <Menu.Item onSelect={onMoveDown} className={MENU_ITEM}>
              <ArrowDownIcon /> Move down
            </Menu.Item>
          )}
          <Menu.Item onSelect={onEdit} className={MENU_ITEM}>
            <Pencil1Icon /> Edit note
          </Menu.Item>
          <Menu.Item onSelect={() => void remove({ itemId })} className={cn(MENU_ITEM, "text-danger")}>
            <TrashIcon /> Remove from collection
          </Menu.Item>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}

function ItemNoteEditor({ item, onDone }: { item: ItemView; onDone: () => void }) {
  const setNote = useMutation(api.collections.setItemNote);
  const [text, setText] = useState(item.note ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="px-4 pb-1"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          await setNote({ itemId: item._id, note: text.trim() || null });
          onDone();
        } catch (err) {
          setError(errorMessage(err));
          setBusy(false);
        }
      }}
    >
      <textarea
        value={text}
        autoFocus
        rows={2}
        aria-label="Note"
        placeholder="Why is this here? Everyone who can see the collection can read this."
        ref={(el) => {
          if (el) autoGrow(el);
        }}
        onChange={(e) => {
          setText(e.target.value);
          autoGrow(e.target);
        }}
        className="block w-full resize-none rounded-md border border-line bg-bg px-3 py-2 font-serif text-[17px] leading-relaxed placeholder:text-ink-3 focus:border-line-strong focus:outline-none"
      />
      {error && (
        <p role="alert" className="mt-2 text-[13px] text-danger">
          {error}
        </p>
      )}
      <div className="mt-2 flex items-center justify-end gap-2">
        <Remaining length={text.length} max={MAX_ITEM_NOTE} />
        <Button type="button" size="sm" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={busy || text.length > MAX_ITEM_NOTE}>
          Save
        </Button>
      </div>
    </form>
  );
}

/** The owner: Edit and Delete. Anyone else signed in: Report. */
function CollectionMenu({ collection }: { collection: Collection }) {
  const { isAuthenticated } = useConvexAuth();
  const remove = useMutation(api.collections.remove);
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [reporting, setReporting] = useState(false);
  const toDialog = useRef(false);
  if (!collection.viewerIsOwner && !isAuthenticated) return null;
  return (
    <>
      <Menu.Root>
        <Menu.Trigger
          aria-label="Collection options"
          className="rounded-full p-1.5 text-ink-3 hover:bg-sunken hover:text-ink"
        >
          <DotsHorizontalIcon />
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Content
            align="end"
            sideOffset={4}
            className={MENU_CONTENT}
            onCloseAutoFocus={(e) => {
              if (toDialog.current) e.preventDefault();
              toDialog.current = false;
            }}
          >
            {collection.viewerIsOwner ? (
              <>
                <Menu.Item
                  onSelect={() => {
                    toDialog.current = true;
                    setEditing(true);
                  }}
                  className={MENU_ITEM}
                >
                  <Pencil1Icon /> Edit collection
                </Menu.Item>
                <Menu.Item
                  onSelect={async () => {
                    if (!window.confirm(`Delete ${collection.title}? The snippets and posts in it stay.`)) return;
                    await remove({ collectionId: collection._id });
                    router.push("/snippets?tab=collections");
                  }}
                  className={cn(MENU_ITEM, "text-danger")}
                >
                  <TrashIcon /> Delete collection
                </Menu.Item>
              </>
            ) : (
              <Menu.Item
                onSelect={() => {
                  toDialog.current = true;
                  setReporting(true);
                }}
                className={cn(MENU_ITEM, "text-danger")}
              >
                <ExclamationTriangleIcon /> Report collection
              </Menu.Item>
            )}
          </Menu.Content>
        </Menu.Portal>
      </Menu.Root>
      {collection.viewerIsOwner ? (
        editing && <CollectionDialog open editing={collection} onClose={() => setEditing(false)} />
      ) : (
        <ReportDialog
          target={{ kind: "collection", id: collection._id }}
          subject="this collection"
          open={reporting}
          onClose={() => setReporting(false)}
        />
      )}
    </>
  );
}
