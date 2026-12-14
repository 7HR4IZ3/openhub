"use client";

import { ShowMore } from "@/components/ui/show-more";
import * as Menu from "@radix-ui/react-dropdown-menu";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  DotsHorizontalIcon,
  DragHandleDots2Icon,
  ExclamationTriangleIcon,
  FileTextIcon,
  LockClosedIcon,
  Pencil1Icon,
  StarIcon,
  TrashIcon,
} from "@radix-ui/react-icons";
import { useAction, useConvexAuth, useMutation, usePaginatedQuery, useQuery } from "convex/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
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
import { SaveSnippetIcon, TourIcon } from "@/components/ui/action-icons";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { MENU_CONTENT, MENU_ITEM } from "@/components/ui/menu";
import {
  dropBefore,
  isSameSpot,
  MAX_ITEM_NOTE,
  moveBefore,
  readerBlobUrl,
  readerTreeUrl,
  shortSha,
} from "@/lib/source";
import { isPinned, MAX_TOUR_NOTE, parseStepLink, stepLabel, tourStepUrl, type StepLink } from "@/lib/tours";
import { cn } from "@/lib/utils";
import { CollectionDialog } from "./collection-dialog";
import { linkLinesUrl, loadLinkLines, StepCodeBody, StepCodeToggle, useStepCode } from "./step-code";
import { CodeSnippet } from "@/components/posts/code-snippet";
import { clearPickedLink, startTourPick, usePickedLink } from "@/components/tours/pick";
import { useTourProgress } from "@/components/tours/progress";
import { useMentionPicker } from "@/components/posts/mention-picker";

const PAGE = 50;

/** `/u/<login>/c/<slug>`: a collection's title, description and items in order. */
export function CollectionPage({ login, slug }: { login: string; slug: string }) {
  const collection = useQuery(api.collections.get, { login, slug });
  return (
    <>
      <PageHeader
        title={collection?.isTour ? "Tour" : "Collection"}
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
  // Where this device left the tour: past step 1, reading carries on from there.
  const progress = useTourProgress(c._id, c.itemCount);
  const resume = c.isTour && progress.last !== null && progress.last > 1 ? progress.last : null;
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
          {c.itemCount} {c.isTour ? (c.itemCount === 1 ? "step" : "steps") : c.itemCount === 1 ? "item" : "items"}
        </span>
        {c.staffPick && (
          <>
            <span aria-hidden>·</span>
            <span className="flex items-center gap-1 text-accent">
              <StarIcon /> Staff pick
            </span>
          </>
        )}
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
      {c.isTour && (
        <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2">
          {resume !== null ? (
            <>
              <Link
                href={tourStepUrl(c.owner.login, c.slug, resume)}
                className="inline-flex h-9 items-center gap-2 rounded-full bg-ink px-4 text-[14px] font-semibold text-bg hover:opacity-90"
              >
                <TourIcon className="size-[17px]" />
                Continue at step {resume}
              </Link>
              <Link
                href={tourStepUrl(c.owner.login, c.slug, 1)}
                className="inline-flex h-9 items-center rounded-full border border-line px-4 text-[14px] font-semibold hover:bg-sunken"
              >
                Start over
              </Link>
            </>
          ) : (
            c.itemCount > 0 && (
              <Link
                href={tourStepUrl(c.owner.login, c.slug, 1)}
                className="inline-flex h-9 items-center gap-2 rounded-full bg-ink px-4 text-[14px] font-semibold text-bg hover:opacity-90"
              >
                <TourIcon className="size-[17px]" />
                Start the tour
              </Link>
            )
          )}
          {c.tourRepo && (
            <span className="text-[14px] text-ink-3">
              Through{" "}
              <Link
                href={readerTreeUrl(c.tourRepo.owner, c.tourRepo.repo)}
                className="font-mono text-[13px] text-ink-2 hover:text-ink hover:underline"
              >
                {c.tourRepo.owner}/{c.tourRepo.repo}
              </Link>
            </span>
          )}
        </div>
      )}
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
            ? collection.isTour
              ? "Paste a link to a file below. Snippets and posts can be steps too, from their “…” menus."
              : "Add snippets from your library, or posts, from their “…” menus."
            : "Nothing here yet."}
        </p>
      ) : (
        <ItemList
          items={results}
          owner={collection.viewerIsOwner}
          tour={collection.isTour ? { login: collection.owner.login, slug: collection.slug } : null}
          tagIn={collection.visibility === "public" ? collection._id : null}
        />
      )}
      {status === "CanLoadMore" && <ShowMore onClick={() => loadMore(PAGE)} />}
      {collection.isTour && collection.viewerIsOwner && status === "Exhausted" && (
        <AddStepForm
          collectionId={collection._id}
          tourRepo={collection.tourRepo}
          tagging={collection.visibility === "public"}
          home={`/u/${encodeURIComponent(collection.owner.login)}/c/${encodeURIComponent(collection.slug)}`}
          title={collection.title}
        />
      )}
    </>
  );
}

/** A drag in progress: which row, how far it has moved, and where it would land. */
type Drag = { from: number; dy: number; before: number | null };

/**
 * The items. The owner reorders them by dragging the handle (mouse, pen or
 * touch), with the arrow keys on the focused handle, or with Move up/down in
 * the item's menu. A move shows at once and is kept by `moveItem`.
 */
export function ItemList({
  items: loaded,
  owner,
  tour = null,
  tagIn = null,
}: {
  items: ItemView[];
  owner: boolean;
  /** A tour's owner and slug: each item links to its step. */
  tour?: { login: string; slug: string } | null;
  /** A public collection, whose notes can tag people (F54). */
  tagIn?: Id<"collections"> | null;
}) {
  const move = useMutation(api.collections.moveItem);
  // A move the server hasn't sent back yet, shown meanwhile.
  const [pending, setPending] = useState<{ id: Id<"collectionItems">; beforeId: Id<"collectionItems"> | null } | null>(
    null,
  );
  const [seen, setSeen] = useState(loaded);
  if (seen !== loaded) {
    setSeen(loaded);
    setPending(null);
  }
  const items = pending ? moveBefore(loaded, pending.id, pending.beforeId, (i) => i._id) : loaded;
  const [drag, setDrag] = useState<Drag | null>(null);
  const start = useRef<{ from: number; y: number; middles: number[] } | null>(null);
  const rows = useRef<(HTMLLIElement | null)[]>([]);
  const [said, setSaid] = useState("");
  // The handle that moved by keyboard keeps focus after the list reorders.
  const refocus = useRef<Id<"collectionItems"> | null>(null);
  useEffect(() => {
    const id = refocus.current;
    if (!id) return;
    refocus.current = null;
    document.querySelector<HTMLElement>(`[data-handle="${id}"]`)?.focus();
  });

  function moveTo(from: number, before: number | null) {
    if (isSameSpot(from, before, items.length)) return;
    const item = items[from]!;
    const beforeId = before === null ? null : items[before]!._id;
    setPending({ id: item._id, beforeId });
    const to = before === null ? items.length : before > from ? before : before + 1;
    setSaid(`Moved to position ${to} of ${items.length}.`);
    void move({ itemId: item._id, beforeId }).catch(() => {
      setPending(null);
      setSaid("Couldn't move it. Try again.");
    });
  }

  const pageY = (e: React.PointerEvent) => e.clientY + window.scrollY;

  const handle = (i: number) => ({
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      // Row middles in page coordinates, so scrolling during the drag doesn't move them.
      const middles = rows.current.slice(0, items.length).map((el) => {
        const r = el?.getBoundingClientRect();
        return r ? r.top + window.scrollY + r.height / 2 : 0;
      });
      start.current = { from: i, y: pageY(e), middles };
      setDrag({ from: i, dy: 0, before: null });
    },
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
      const s = start.current;
      if (!s) return;
      // Near the top or bottom of the screen, the page scrolls along.
      if (e.clientY < 72) window.scrollBy(0, -12);
      else if (e.clientY > window.innerHeight - 72) window.scrollBy(0, 12);
      const y = pageY(e);
      setDrag({ from: s.from, dy: y - s.y, before: dropBefore(s.middles, y, s.from) });
    },
    onPointerUp: (e: React.PointerEvent<HTMLElement>) => {
      const s = start.current;
      start.current = null;
      setDrag(null);
      if (s) moveTo(s.from, dropBefore(s.middles, pageY(e), s.from));
    },
    onPointerCancel: () => {
      start.current = null;
      setDrag(null);
    },
    onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => {
      const up = e.key === "ArrowUp";
      if (!up && e.key !== "ArrowDown") return;
      e.preventDefault();
      if (up ? i === 0 : i === items.length - 1) return;
      refocus.current = items[i]!._id;
      moveTo(i, up ? i - 1 : i + 2 < items.length ? i + 2 : null);
    },
  });

  // Where the dragged row would land, unless that is where it is.
  const target = drag && !isSameSpot(drag.from, drag.before, items.length) ? drag.before : undefined;
  return (
    <>
      <ol className="relative">
        {items.map((item, i) => (
          <li
            key={item._id}
            ref={(el) => {
              rows.current[i] = el;
            }}
            style={drag?.from === i ? { transform: `translateY(${drag.dy}px)` } : undefined}
            className={cn(
              "relative border-b border-line bg-bg",
              drag?.from === i && "z-10 rounded-lg border shadow-[0_12px_32px_rgba(0,0,0,0.18)]",
              target === i &&
                "before:absolute before:inset-x-0 before:-top-px before:z-20 before:h-0.5 before:bg-accent",
            )}
          >
            <Item
              item={item}
              index={i}
              owner={owner}
              stepHref={tour ? tourStepUrl(tour.login, tour.slug, i + 1) : null}
              tagIn={tagIn}
              handle={owner ? handle(i) : null}
              dragging={drag?.from === i}
              onMoveUp={i > 0 ? () => moveTo(i, i - 1) : null}
              onMoveDown={i < items.length - 1 ? () => moveTo(i, i + 2 < items.length ? i + 2 : null) : null}
            />
          </li>
        ))}
        {target === null && <li aria-hidden className="-mt-px h-0.5 bg-accent" />}
      </ol>
      <p role="status" aria-live="polite" className="sr-only">
        {said}
      </p>
    </>
  );
}

type HandleProps = {
  onPointerDown: (e: React.PointerEvent<HTMLElement>) => void;
  onPointerMove: (e: React.PointerEvent<HTMLElement>) => void;
  onPointerUp: (e: React.PointerEvent<HTMLElement>) => void;
  onPointerCancel: () => void;
  onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => void;
};

function Item({
  item,
  index,
  owner,
  stepHref,
  onMoveUp,
  onMoveDown,
  handle,
  dragging,
  tagIn,
}: {
  item: ItemView;
  index: number;
  owner: boolean;
  stepHref: string | null;
  tagIn: Id<"collections"> | null;
  onMoveUp: (() => void) | null;
  onMoveDown: (() => void) | null;
  /** The owner's drag handle, wired to the list. */
  handle: HandleProps | null;
  dragging: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const { entry } = item;
  const label = stepHref ? "step" : "item";
  return (
    <div>
      <div className="flex min-h-10 items-center gap-1.5 px-4 pt-2 text-[13px] text-ink-3">
        {stepHref ? (
          <Link href={stepHref} className="flex items-center gap-1 font-medium text-accent hover:underline">
            Step {index + 1}
          </Link>
        ) : (
          <span className="font-mono tabular-nums">{index + 1}.</span>
        )}
        {entry.kind === "snippet" && entry.credit && <CreditLine credit={entry.credit} />}
        <div className="ml-auto flex items-center">
          {owner ? (
            <>
              {handle && (
                <button
                  type="button"
                  {...handle}
                  data-handle={item._id}
                  aria-label={`Move ${label} ${index + 1}: drag, or use the up and down arrow keys`}
                  title="Drag to reorder"
                  className={cn(
                    "flex size-9 touch-none items-center justify-center rounded-full text-ink-3 select-none hover:bg-sunken hover:text-ink",
                    dragging ? "cursor-grabbing bg-sunken text-ink" : "cursor-grab",
                  )}
                >
                  <DragHandleDots2Icon className="size-[17px]" />
                </button>
              )}
              <ItemMenu itemId={item._id} onMoveUp={onMoveUp} onMoveDown={onMoveDown} onEdit={() => setEditing(true)} />
            </>
          ) : (
            entry.kind === "snippet" && <ForkButton itemId={item._id} />
          )}
        </div>
      </div>
      {editing ? (
        <ItemNoteEditor
          item={item}
          max={stepHref ? MAX_TOUR_NOTE : MAX_ITEM_NOTE}
          tagIn={tagIn}
          onDone={() => setEditing(false)}
        />
      ) : owner ? (
        <EditableNote note={item.note} onEdit={() => setEditing(true)} />
      ) : (
        item.note && <PostBody text={item.note} className="px-4 pb-1 text-[17px]" />
      )}
      {entry.kind === "snippet" ? (
        <div className="px-4 pt-2 pb-4">
          <SourceCard source={entry.source} />
        </div>
      ) : entry.kind === "file" ? (
        <div className="px-4 pt-2 pb-4">
          <FileStepCard step={entry.step} href={stepHref} />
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

/**
 * The owner's note, edited by clicking it (links in it still open; the
 * keyboard has "Edit note" in the item's menu). Without a note, a quiet
 * "Add a note".
 */
function EditableNote({ note, onEdit }: { note: string | null; onEdit: () => void }) {
  if (!note) {
    return (
      <button
        type="button"
        onClick={onEdit}
        className="mx-2 mb-1 flex h-8 items-center gap-1.5 rounded-md px-2 text-[14px] text-ink-3 hover:bg-sunken hover:text-ink-2"
      >
        <Pencil1Icon /> Add a note
      </button>
    );
  }
  return (
    <div
      title="Click to edit the note"
      onClick={(e) => {
        if ((e.target as HTMLElement).closest("a, button")) return;
        if (window.getSelection()?.toString()) return;
        onEdit();
      }}
      className="mx-2 cursor-text rounded-md px-2 pb-1 transition-colors hover:bg-sunken/60"
    >
      <PostBody text={note} className="text-[17px]" />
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

function ItemNoteEditor({
  item,
  max,
  tagIn,
  onDone,
}: {
  item: ItemView;
  max: number;
  tagIn: Id<"collections"> | null;
  onDone: () => void;
}) {
  const setNote = useMutation(api.collections.setItemNote);
  const [text, setText] = useState(item.note ?? "");
  const mention = useMentionPicker({
    value: text,
    onChange: setText,
    context: { collectionId: tagIn },
    enabled: tagIn !== null,
  });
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
        {...mention.fieldProps}
        onKeyDown={(e) => {
          mention.onKeyDown(e);
        }}
        onChange={(e) => {
          setText(e.target.value);
          autoGrow(e.target);
        }}
        className="block w-full resize-none rounded-md border border-line bg-bg px-3 py-2 font-serif text-[17px] leading-relaxed placeholder:text-ink-3 focus:border-accent focus:outline-none"
      />
      {mention.popover}
      {error && (
        <p role="alert" className="mt-2 text-[13px] text-danger">
          {error}
        </p>
      )}
      <div className="mt-2 flex items-center justify-end gap-2">
        <Remaining length={text.length} max={max} />
        <Button type="button" size="sm" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={busy || text.length > max}>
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
  const setStaffPick = useMutation(api.tours.setStaffPick);
  const viewer = useQuery(api.users.viewer, isAuthenticated ? {} : "skip");
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [reporting, setReporting] = useState(false);
  const toDialog = useRef(false);
  if (!collection.viewerIsOwner && !isAuthenticated) return null;
  // Admins choose public tours for Explore.
  const canPick = viewer?.role === "admin" && collection.isTour && collection.visibility === "public";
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
            {canPick && (
              <Menu.Item
                onSelect={() => void setStaffPick({ collectionId: collection._id, picked: !collection.staffPick })}
                className={MENU_ITEM}
              >
                <StarIcon /> {collection.staffPick ? "Remove from staff picks" : "Make a staff pick"}
              </Menu.Item>
            )}
            {collection.viewerIsOwner ? (
              <>
                <Menu.Item
                  onSelect={() => {
                    toDialog.current = true;
                    setEditing(true);
                  }}
                  className={MENU_ITEM}
                >
                  <Pencil1Icon /> {collection.isTour ? "Edit tour" : "Edit collection"}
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

type FileStep = Extract<ItemView["entry"], { kind: "file" }>["step"];

/**
 * A tour's file step: where it is and its commit, linking to the step. Its
 * lines are folded; the chevron unfolds them here, fetched once at the
 * step's commit.
 */
export function FileStepCard({ step, href }: { step: FileStep; href: string | null }) {
  const range = step.startLine !== null && step.endLine !== null ? { start: step.startLine, end: step.endLine } : null;
  const target = href ?? readerBlobUrl(step.owner, step.repo, step.commitSha, step.path, range);
  const code = useStepCode(step);
  const id = useId();
  return (
    <div className="overflow-hidden rounded-lg border border-line bg-surface">
      <div className="flex items-center gap-1 pr-1">
        <Link href={target} className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2.5 hover:bg-sunken/50">
          <FileTextIcon className="size-4 shrink-0 text-ink-3" />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-mono text-[13px]">
              {step.path}
              {range && (
                <span className="text-ink-3">
                  :{range.start === range.end ? range.start : `${range.start}–${range.end}`}
                </span>
              )}
            </span>
            <span className="block truncate font-mono text-[12px] text-ink-3">
              {step.owner}/{step.repo} · {step.ref ? `${step.ref} @ ` : ""}
              {shortSha(step.commitSha)}
            </span>
          </span>
        </Link>
        <StepCodeToggle open={code.open} onClick={code.toggle} controls={id} />
      </div>
      {code.open && <StepCodeBody id={id} step={step} state={code} />}
    </div>
  );
}

/**
 * The owner adds a file step by pasting a link, or by picking lines in the
 * reader; the server pins it to a commit and checks it is public. The link's
 * file and first lines show before it is added.
 */
function AddStepForm({
  collectionId,
  tourRepo,
  tagging,
  home,
  title,
}: {
  collectionId: Id<"collections">;
  tourRepo: { owner: string; repo: string } | null;
  /** Whether the tour is public, so its notes can tag people (F54). */
  tagging: boolean;
  /** The tour's page and title, for picking lines in the reader. */
  home: string;
  title: string;
}) {
  const addStep = useAction(api.tours.addStep);
  const [link, setLink] = useState("");
  const [shown, setShown] = useState("");
  // Lines picked in the reader arrive here, once, after hydration.
  const picked = usePickedLink();
  const [took, setTook] = useState(false);
  if (picked && !took) {
    setTook(true);
    setLink(picked);
    setShown(picked);
  }
  const [note, setNote] = useState("");
  const mention = useMentionPicker({ value: note, onChange: setNote, context: { collectionId }, enabled: tagging });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const noteField = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!picked) return;
    clearPickedLink();
    form.current?.scrollIntoView({ block: "center" });
    noteField.current?.focus({ preventScroll: true });
  }, [picked]);

  // The preview follows the field after a pause in typing.
  useEffect(() => {
    const t = setTimeout(() => setShown(link), 350);
    return () => clearTimeout(t);
  }, [link]);
  const parsed = parseStepLink(shown);
  const repo = tourRepo ?? (parsed ? { owner: parsed.owner, repo: parsed.repo } : null);
  const elsewhere =
    !!parsed &&
    !!tourRepo &&
    `${parsed.owner}/${parsed.repo}`.toLowerCase() !== `${tourRepo.owner}/${tourRepo.repo}`.toLowerCase();
  const pickHref = parsed
    ? readerBlobUrl(parsed.owner, parsed.repo, parsed.ref, parsed.path, parsed.range)
    : repo
      ? readerTreeUrl(repo.owner, repo.repo)
      : null;

  return (
    <form
      id="add-step"
      ref={form}
      className="scroll-mt-20 border-b border-line px-4 py-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy || !link.trim()) return;
        setBusy(true);
        setError(null);
        try {
          await addStep({ collectionId, link: link.trim(), note: note.trim() || null });
          setLink("");
          setShown("");
          setNote("");
        } catch (err) {
          setError(errorMessage(err));
        } finally {
          setBusy(false);
        }
      }}
    >
      <h3 className="text-[15px] font-semibold">Add a step</h3>
      <p className="mt-0.5 text-[13px] text-ink-3">
        A file or lines in {tourRepo ? `${tourRepo.owner}/${tourRepo.repo}` : "a public repository"}: paste its link
        from the reader or GitHub, or pick the lines in the reader. Branches are pinned to their current commit.
      </p>
      <div className="mt-3 flex items-center gap-2">
        <input
          value={link}
          onChange={(e) => setLink(e.target.value)}
          placeholder="https://github.com/owner/repo/blob/main/src/file.ts#L10-L30"
          aria-label="Link to a file"
          inputMode="url"
          className="block h-10 min-w-0 flex-1 rounded-md border border-line bg-bg px-3 font-mono text-[16px] placeholder:text-ink-3 focus:border-accent focus:outline-none sm:text-[13px]"
        />
        {pickHref && (
          <Link
            href={pickHref}
            onClick={() => startTourPick({ home, title, repo: repo ? `${repo.owner}/${repo.repo}` : null })}
            title="Pick the lines in the reader, then choose Add to tour"
            className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-md border border-line px-3 text-[13px] font-medium text-ink-2 hover:bg-sunken hover:text-ink"
          >
            <TourIcon className="size-4" />
            <span className="max-sm:sr-only">Pick lines in the reader</span>
          </Link>
        )}
      </div>
      {shown.trim() && !parsed ? (
        <p className="mt-2 text-[13px] text-ink-3">
          That isn&apos;t a link to a file. Paste one from GitHub or the reader.
        </p>
      ) : elsewhere ? (
        <p className="mt-2 text-[13px] text-danger">
          Steps in this tour come from {tourRepo!.owner}/{tourRepo!.repo}.
        </p>
      ) : (
        parsed && <LinkPreview key={linkLinesUrl(parsed)} link={parsed} />
      )}
      <textarea
        value={note}
        rows={2}
        aria-label="Note"
        placeholder="What should readers notice here? (optional)"
        {...mention.fieldProps}
        ref={noteField}
        onKeyDown={(e) => {
          mention.onKeyDown(e);
        }}
        onChange={(e) => {
          setNote(e.target.value);
          autoGrow(e.target);
        }}
        className="mt-2 block w-full resize-none rounded-md border border-line bg-bg px-3 py-2 font-serif text-[17px] leading-relaxed placeholder:text-ink-3 focus:border-accent focus:outline-none"
      />
      {mention.popover}
      {error && (
        <p role="alert" className="mt-2 text-[13px] text-danger">
          {error}
        </p>
      )}
      <div className="mt-2 flex items-center justify-end gap-2">
        <Remaining length={note.length} max={MAX_TOUR_NOTE} />
        <Button type="submit" size="sm" disabled={busy || !link.trim() || note.length > MAX_TOUR_NOTE}>
          {busy ? "Adding…" : "Add step"}
        </Button>
      </div>
    </form>
  );
}

/** What a pasted link would add: its file, lines and commit, and the first of its lines. */
function LinkPreview({ link }: { link: StepLink }) {
  const [lines, setLines] = useState<Awaited<ReturnType<typeof loadLinkLines>> | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    loadLinkLines(link)
      .then((l) => live && setLines(l))
      .catch((e: unknown) => live && setError(e instanceof Error ? e.message : "Couldn't load that file."));
    return () => {
      live = false;
    };
  }, [link]);
  return (
    <div
      aria-live="polite"
      aria-busy={!lines && !error}
      className="mt-2 overflow-hidden rounded-lg border border-line bg-surface"
    >
      <div className="flex items-center gap-3 px-3 py-2">
        <FileTextIcon className="size-4 shrink-0 text-ink-3" />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-mono text-[13px]">
            {stepLabel({
              path: link.path,
              startLine: link.range?.start ?? null,
              endLine: link.range?.end ?? null,
            })}
          </span>
          <span className="block truncate font-mono text-[12px] text-ink-3">
            {link.owner}/{link.repo} · {isPinned(link.ref) ? "" : `${link.ref} @ `}
            {lines ? shortSha(lines.commitSha) : isPinned(link.ref) ? shortSha(link.ref) : "…"}
          </span>
        </span>
      </div>
      <div className="border-t border-line">
        {lines ? (
          <CodeSnippet code={lines.code} language={lines.language} startLine={lines.start} collapseAfter={8} />
        ) : error ? (
          <p role="alert" className="px-3 py-2.5 text-[13px] text-danger">
            {error}
          </p>
        ) : (
          <div className="space-y-2 px-3 py-3" aria-label="Loading the lines">
            {[64, 48, 80].map((w) => (
              <div key={w} className="h-3 animate-pulse rounded bg-sunken" style={{ width: `${w}%` }} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
