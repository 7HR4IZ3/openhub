"use client";

import { Cross2Icon } from "@radix-ui/react-icons";
import { useMutation, useQuery } from "convex/react";
import { useRouter } from "next/navigation";
import { api } from "@/convex/_generated/api";
import { ClockIcon, DraftsIcon } from "@/components/ui/action-icons";
import { SectionTitle } from "@/components/ui/section-title";
import { Skeleton } from "@/components/ui/skeleton";
import { timeAgo } from "@/lib/utils";
import { writeDraft } from "./draft";

function excerpt(bodies: string[]): string {
  const first = bodies.find((b) => b.trim()) ?? "";
  return first.trim().replace(/\s+/g, " ");
}

function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="grid size-8 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-sunken hover:text-ink"
    >
      <Cross2Icon />
    </button>
  );
}

/** Write's drafts and scheduled posts: open a draft, cancel a post, dismiss a failure. */
export function DraftsView() {
  const router = useRouter();
  const drafts = useQuery(api.drafts.list);
  const scheduled = useQuery(api.scheduledPosts.list);
  const removeDraft = useMutation(api.drafts.remove);
  const cancel = useMutation(api.scheduledPosts.cancel);

  if (drafts === undefined || scheduled === undefined) {
    return (
      <div className="space-y-3 px-4 py-5" aria-hidden>
        <Skeleton className="h-14" />
        <Skeleton className="h-14" />
      </div>
    );
  }
  if (drafts.length === 0 && scheduled.length === 0) {
    return (
      <div className="px-6 py-16 text-center">
        <p className="font-serif text-xl">No drafts</p>
        <p className="mx-auto mt-2 max-w-[40ch] text-sm text-ink-2">
          What you write is kept here as you type, and scheduled posts wait here until they&apos;re out.
        </p>
      </div>
    );
  }

  return (
    <>
      {scheduled.length > 0 && (
        <section aria-labelledby="scheduled">
          <SectionTitle id="scheduled" icon={<ClockIcon className="size-[18px]" />}>
            Scheduled
          </SectionTitle>
          <ul>
            {scheduled.map((s) => (
              <li key={s._id} className="flex items-start gap-3 border-b border-line px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] text-ink-3 tabular-nums">
                    <time dateTime={new Date(s.runAt).toISOString()}>
                      {new Date(s.runAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
                    </time>
                    {s.parts.length > 1 && <> · {s.parts.length} posts</>}
                  </p>
                  <p className="mt-0.5 line-clamp-2 font-serif text-[17px]">{excerpt(s.parts.map((p) => p.body))}</p>
                  {s.status === "failed" && <p className="mt-1 text-[13px] text-danger">Not published: {s.error}</p>}
                </div>
                <RemoveButton
                  label={s.status === "failed" ? "Dismiss" : "Cancel"}
                  onClick={() => void cancel({ scheduledId: s._id })}
                />
              </li>
            ))}
          </ul>
        </section>
      )}
      {drafts.length > 0 && (
        <section aria-labelledby="drafts">
          <SectionTitle id="drafts" icon={<DraftsIcon className="size-[18px]" />}>
            Drafts
          </SectionTitle>
          <ul>
            {drafts.map((d) => (
              <li key={d._id} className="flex items-start gap-3 border-b border-line">
                <button
                  type="button"
                  onClick={() => {
                    writeDraft({
                      bodies: d.bodies,
                      search: d.search,
                      context: d.context,
                      partSources: [],
                      draftId: d._id,
                    });
                    router.push(`/compose${d.search ? `?${d.search}` : ""}`);
                  }}
                  className="min-w-0 flex-1 px-4 py-3 text-left transition-colors hover:bg-surface/60"
                >
                  <p className="text-[13px] text-ink-3">
                    {timeAgo(d.updatedAt)}
                    {d.bodies.length > 1 && <> · {d.bodies.length} posts</>}
                  </p>
                  <p className="mt-0.5 line-clamp-2 font-serif text-[17px]">{excerpt(d.bodies)}</p>
                </button>
                <span className="pt-2.5 pr-3">
                  <RemoveButton label="Delete draft" onClick={() => void removeDraft({ draftId: d._id })} />
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
