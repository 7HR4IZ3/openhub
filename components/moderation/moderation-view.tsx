"use client";

import { useMutation, usePaginatedQuery } from "convex/react";
import Link from "next/link";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import type { QueueItem } from "@/convex/moderation";
import type { ModAction, ModTarget } from "@/convex/schema";
import { useViewer } from "@/components/shell/account";
import { PageHeader } from "@/components/shell/page-header";
import { errorMessage } from "@/components/posts/composer";
import { PostBody } from "@/components/posts/post-body";
import { PostSkeletons } from "@/components/posts/post-list";
import { SourceCard } from "@/components/posts/source-card";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Tabs } from "@/components/ui/tabs";
import { cn, timeAgo } from "@/lib/utils";
import { REASON_LABELS } from "./reasons";

const PAGE = 20;

/** The moderation queue (open reports grouped by target) and the action log. Moderators only. */
export function ModerationView() {
  const { loading, viewer } = useViewer();
  const [tab, setTab] = useState<"queue" | "log">("queue");
  const allowed = viewer !== null && viewer.role !== "user";
  return (
    <>
      <PageHeader title="Moderation" back="/">
        {allowed && (
          <Tabs
            label="Moderation"
            items={[
              { key: "queue", label: "Reports", active: tab === "queue", onSelect: () => setTab("queue") },
              { key: "log", label: "Log", active: tab === "log", onSelect: () => setTab("log") },
            ]}
          />
        )}
      </PageHeader>
      {loading ? (
        <PostSkeletons count={2} />
      ) : !allowed ? (
        <p className="px-6 py-16 text-center font-serif text-xl">You don&apos;t have access to this page.</p>
      ) : tab === "queue" ? (
        <Queue />
      ) : (
        <Log />
      )}
    </>
  );
}

function useAct() {
  const act = useMutation(api.moderation.act);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  async function run(target: ModTarget, action: ModAction, note: string | null, confirm?: string) {
    if (confirm && !window.confirm(confirm)) return;
    setPending(true);
    setError(null);
    try {
      await act({ target, action, note });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setPending(false);
    }
  }
  return { run, error, pending };
}

function Queue() {
  const { results, status, loadMore } = usePaginatedQuery(api.moderation.queue, {}, { initialNumItems: PAGE });
  if (status === "LoadingFirstPage") return <PostSkeletons count={2} />;
  if (results.length === 0) {
    return (
      <div className="px-6 py-16 text-center">
        <p className="font-serif text-xl">No open reports</p>
        <p className="mt-2 text-sm text-ink-2">New reports, and posts held for review, show up here.</p>
      </div>
    );
  }
  return (
    <>
      {results.map((item) => (
        <QueueCard key={item._id} item={item} />
      ))}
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

function Flag({ children, tone = "plain" }: { children: React.ReactNode; tone?: "plain" | "danger" }) {
  return (
    <span
      className={cn(
        "rounded px-1.5 py-0.5 text-[12px] font-medium",
        tone === "danger" ? "bg-danger/10 text-danger" : "bg-sunken text-ink-2",
      )}
    >
      {children}
    </span>
  );
}

function QueueCard({ item }: { item: QueueItem }) {
  const { run, error, pending } = useAct();
  const [note, setNote] = useState("");
  const { post, user, collection, target } = item;
  const author = post?.author ?? collection?.owner ?? null;
  const say = (action: ModAction, confirm?: string) => void run(target, action, note.trim() || null, confirm);
  const gone =
    target.kind === "post" ? post === null : target.kind === "collection" ? collection === null : user === null;

  return (
    <article className="border-b border-line px-4 py-4">
      <header className="flex flex-wrap items-center gap-1.5 text-[13px] text-ink-3">
        <span className="font-semibold text-ink">
          {item.count} {item.count === 1 ? "report" : "reports"}
        </span>
        <span aria-hidden>·</span>
        {item.reasons.map((r) => (
          <Flag key={r.reason}>
            {REASON_LABELS[r.reason]}
            {r.count > 1 ? ` ×${r.count}` : ""}
          </Flag>
        ))}
        <span aria-hidden>·</span>
        <span>since {timeAgo(item.firstAt)}</span>
      </header>

      {target.kind === "collection" ? (
        collection === null ? (
          <p className="mt-3 text-sm text-ink-2">This collection was deleted by its owner.</p>
        ) : (
          <div className="mt-3 rounded-xl border border-line p-3">
            <div className="flex flex-wrap items-center gap-1.5 text-[14px]">
              <Flag>Collection</Flag>
              {collection.owner ? (
                <Link
                  href={`/u/${collection.owner.login}`}
                  className="flex items-center gap-1.5 font-semibold hover:underline"
                >
                  <Avatar src={collection.owner.avatarUrl} name={collection.owner.login} size={20} />@
                  {collection.owner.login}
                </Link>
              ) : (
                <span className="text-ink-3">Deleted account</span>
              )}
              <span className="text-ink-3">
                · {collection.itemCount} {collection.itemCount === 1 ? "item" : "items"}
              </span>
              {collection.visibility === "private" && <Flag>Private</Flag>}
              {collection.held && <Flag>Held</Flag>}
              {collection.removed && <Flag tone="danger">Removed</Flag>}
              {collection.ownerSuspended && <Flag tone="danger">Owner suspended</Flag>}
              {collection.owner && (
                <Link
                  href={`/u/${collection.owner.login}/c/${collection.slug}`}
                  className="ml-auto text-[13px] text-accent hover:underline"
                >
                  Open
                </Link>
              )}
            </div>
            <p className="mt-1.5 font-serif text-[18px] font-semibold">{collection.title}</p>
            {collection.description && <PostBody text={collection.description} className="mt-1 text-[16px]" />}
          </div>
        )
      ) : target.kind === "post" ? (
        post === null ? (
          <p className="mt-3 text-sm text-ink-2">This post was deleted by its author.</p>
        ) : (
          <div className="mt-3 rounded-xl border border-line p-3">
            <div className="flex flex-wrap items-center gap-1.5 text-[14px]">
              {author ? (
                <Link href={`/u/${author.login}`} className="flex items-center gap-1.5 font-semibold hover:underline">
                  <Avatar src={author.avatarUrl} name={author.login} size={20} />@{author.login}
                </Link>
              ) : (
                <span className="text-ink-3">Deleted account</span>
              )}
              <span className="text-ink-3">· {timeAgo(post.createdAt)}</span>
              {post.isReply && <Flag>Reply</Flag>}
              {post.held && <Flag>Held</Flag>}
              {post.removed && <Flag tone="danger">Removed</Flag>}
              {post.authorSuspended && <Flag tone="danger">Author suspended</Flag>}
              {!post.held && !post.removed && (
                <Link href={`/posts/${target.id}`} className="ml-auto text-[13px] text-accent hover:underline">
                  Open
                </Link>
              )}
            </div>
            {post.body && <PostBody text={post.body} className="mt-1.5 text-[16px]" />}
            {post.sources[0] && <SourceCard source={post.sources[0]} className="mt-2" collapseAfter={8} />}
          </div>
        )
      ) : user === null ? (
        <p className="mt-3 text-sm text-ink-2">This account no longer exists.</p>
      ) : (
        <Link
          href={`/u/${user.user.login}`}
          className="mt-3 flex items-center gap-3 rounded-xl border border-line p-3 hover:bg-sunken/50"
        >
          <Avatar src={user.user.avatarUrl} name={user.user.login} size={40} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] font-semibold">{user.user.name ?? user.user.login}</span>
            <span className="block truncate text-[14px] text-ink-3">@{user.user.login}</span>
          </span>
          {user.role !== "user" && <Flag>{user.role}</Flag>}
          {user.suspended && <Flag tone="danger">Suspended</Flag>}
        </Link>
      )}

      {item.notes.length > 0 && (
        <ul className="mt-3 space-y-1.5">
          {item.notes.map((n, i) => (
            <li key={i} className="text-[14px] text-ink-2">
              <span className="font-medium text-ink">{n.reporter ? `@${n.reporter}` : "Automatic"}</span>{" "}
              <span className="text-ink-3">({REASON_LABELS[n.reason]})</span>: {n.note}
            </li>
          ))}
        </ul>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <label htmlFor={`note-${item._id}`} className="sr-only">
          Note for the log
        </label>
        <input
          id={`note-${item._id}`}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={500}
          placeholder="Note for the log (optional)"
          className="h-8 min-w-0 flex-1 basis-full rounded-md border border-line bg-surface px-2.5 text-[16px] placeholder:text-ink-3 focus:border-line-strong focus:outline-none sm:basis-0 sm:text-[13px]"
        />
        <Button size="sm" variant="outline" disabled={pending} onClick={() => say("dismiss")}>
          Dismiss
        </Button>
        {collection?.held && !collection.removed && (
          <Button size="sm" variant="outline" disabled={pending} onClick={() => say("approve")}>
            Approve
          </Button>
        )}
        {collection && !collection.removed && (
          <Button
            size="sm"
            variant="outline"
            className="text-danger"
            disabled={pending}
            onClick={() => say("remove", "Remove this collection? Its owner will see it was removed by moderators.")}
          >
            Remove collection
          </Button>
        )}
        {post?.held && !post.removed && (
          <Button size="sm" variant="outline" disabled={pending} onClick={() => say("approve")}>
            Approve
          </Button>
        )}
        {post && !post.removed && (
          <Button
            size="sm"
            variant="outline"
            className="text-danger"
            disabled={pending}
            onClick={() => say("remove", "Remove this post? Its author will see it was removed by moderators.")}
          >
            Remove post
          </Button>
        )}
        {!gone &&
          (target.kind === "user"
            ? !user?.suspended && user?.role === "user"
            : !(post?.authorSuspended || collection?.ownerSuspended) && author) && (
            <Button
              size="sm"
              variant="outline"
              className="text-danger"
              disabled={pending}
              onClick={() =>
                say("suspend", "Suspend this account? They will be able to read but not post, react or follow.")
              }
            >
              Suspend {target.kind === "user" ? `@${user?.user.login}` : `@${author?.login}`}
            </Button>
          )}
      </div>
      {error && (
        <p role="alert" className="mt-2 text-[13px] text-danger">
          {error}
        </p>
      )}
    </article>
  );
}

const DID: Record<ModAction, string> = {
  dismiss: "dismissed reports on",
  remove: "removed",
  restore: "restored",
  suspend: "suspended",
  unsuspend: "unsuspended",
  approve: "approved",
};

function Log() {
  const { results, status, loadMore } = usePaginatedQuery(api.moderation.log, {}, { initialNumItems: PAGE });
  const { run, error, pending } = useAct();
  if (status === "LoadingFirstPage") return <PostSkeletons count={2} />;
  if (results.length === 0) return <p className="px-4 py-12 text-center text-sm text-ink-3">No actions yet.</p>;
  return (
    <>
      {error && (
        <p role="alert" className="border-b border-line px-4 py-2 text-[13px] text-danger">
          {error}
        </p>
      )}
      <ol>
        {results.map((e) => (
          <li key={e._id} className="flex items-start gap-3 border-b border-line px-4 py-3">
            <div className="min-w-0 flex-1 text-[14px]">
              <p>
                <span className="font-semibold">{e.moderator ? `@${e.moderator}` : "A moderator"}</span> {DID[e.action]}{" "}
                {e.target.kind === "collection" ? (
                  e.href ? (
                    <Link href={e.href} className="text-ink-2 hover:underline">
                      “{e.label}”
                    </Link>
                  ) : (
                    <span className="text-ink-2">{e.label}</span>
                  )
                ) : e.target.kind === "post" ? (
                  <Link href={`/posts/${e.target.id}`} className="text-ink-2 hover:underline">
                    “{e.label || "a post"}”
                  </Link>
                ) : (
                  <span className="text-ink-2">{e.label}</span>
                )}
                <span className="text-ink-3"> · {timeAgo(e.at)}</span>
              </p>
              {e.note && <p className="mt-0.5 text-ink-3">{e.note}</p>}
            </div>
            {e.undo && (
              <Button size="sm" variant="outline" disabled={pending} onClick={() => void run(e.target, e.undo!, null)}>
                {e.undo === "restore" ? "Restore" : "Unsuspend"}
              </Button>
            )}
          </li>
        ))}
      </ol>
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
