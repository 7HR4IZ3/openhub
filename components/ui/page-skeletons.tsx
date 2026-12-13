import { Skeleton } from "@/components/ui/skeleton";

/*
 * Route loading screens: shown the moment a link is tapped, while the
 * server fetches the page. They follow the real pages' shapes (a 53px
 * header, rows of posts) so the page settles in place instead of jumping.
 */

function HeaderBar({ back = false, tabs = 0 }: { back?: boolean; tabs?: number }) {
  return (
    <div className="border-b border-line">
      <div className="flex h-[53px] items-center gap-3 px-4">
        {back ? <Skeleton className="size-8 rounded-full" /> : <Skeleton className="size-8 rounded-full md:hidden" />}
        <Skeleton className="h-5 w-32" />
      </div>
      {tabs > 0 && (
        <div className="flex h-11 items-center justify-around px-4">
          {Array.from({ length: tabs }, (_, i) => (
            <Skeleton key={i} className="h-3.5 w-16" />
          ))}
        </div>
      )}
    </div>
  );
}

function PostRow({ code = false }: { code?: boolean }) {
  return (
    <div className="flex gap-3 border-b border-line px-4 py-4">
      <Skeleton className="size-10 shrink-0 rounded-full" />
      <div className="min-w-0 flex-1 space-y-2">
        <Skeleton className="h-4 w-2/5" />
        <Skeleton className="h-3.5 w-full" />
        <Skeleton className="h-3.5 w-4/5" />
        {code && <Skeleton className="mt-3 h-28 w-full rounded-xl" />}
        <div className="flex gap-8 pt-1">
          <Skeleton className="h-3 w-8" />
          <Skeleton className="h-3 w-8" />
          <Skeleton className="h-3 w-8" />
        </div>
      </div>
    </div>
  );
}

/** A feed: header, optional tabs, and posts, every other one with code. */
export function FeedSkeleton({ tabs = 0, back = false }: { tabs?: number; back?: boolean }) {
  return (
    <div role="status" aria-label="Loading">
      <HeaderBar tabs={tabs} back={back} />
      {Array.from({ length: 5 }, (_, i) => (
        <PostRow key={i} code={i % 2 === 0} />
      ))}
    </div>
  );
}

/** One post and its replies. */
export function PostSkeleton() {
  return (
    <div role="status" aria-label="Loading post">
      <HeaderBar back />
      <div className="border-b border-line px-4 py-4">
        <div className="flex items-center gap-3">
          <Skeleton className="size-10 rounded-full" />
          <div className="space-y-1.5">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-3 w-20" />
          </div>
        </div>
        <Skeleton className="mt-4 h-4 w-full" />
        <Skeleton className="mt-2 h-4 w-3/4" />
        <Skeleton className="mt-4 h-40 w-full rounded-xl" />
        <Skeleton className="mt-4 h-3 w-40" />
      </div>
      <PostRow />
      <PostRow />
    </div>
  );
}

/** A profile: name, bio, counts, tabs, posts. */
export function ProfileSkeleton() {
  return (
    <div role="status" aria-label="Loading profile">
      <HeaderBar back />
      <div className="border-b border-line px-4 pt-4 pb-3">
        <div className="flex items-start justify-between">
          <Skeleton className="size-20 rounded-full" />
          <Skeleton className="h-9 w-24 rounded-full" />
        </div>
        <Skeleton className="mt-3 h-6 w-40" />
        <Skeleton className="mt-1.5 h-3.5 w-24" />
        <Skeleton className="mt-3 h-3.5 w-full" />
        <Skeleton className="mt-2 h-3.5 w-2/3" />
        <div className="mt-3 flex gap-4">
          <Skeleton className="h-3.5 w-20" />
          <Skeleton className="h-3.5 w-20" />
        </div>
      </div>
      <div className="flex h-11 items-center justify-around border-b border-line px-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-3.5 w-14" />
        ))}
      </div>
      <PostRow code />
      <PostRow />
    </div>
  );
}

/** Rows of people, notifications or other short items. */
export function ListSkeleton({ back = false }: { back?: boolean }) {
  return (
    <div role="status" aria-label="Loading">
      <HeaderBar back={back} />
      {Array.from({ length: 8 }, (_, i) => (
        <div key={i} className="flex items-center gap-3 border-b border-line px-4 py-3.5">
          <Skeleton className="size-9 shrink-0 rounded-full" />
          <div className="flex-1 space-y-1.5">
            <Skeleton className="h-3.5 w-1/2" />
            <Skeleton className="h-3 w-1/3" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Write and the settings pages: a header and a form. */
export function FormSkeleton() {
  return (
    <div role="status" aria-label="Loading">
      <HeaderBar back />
      <div className="space-y-4 px-4 py-4">
        <Skeleton className="h-32 w-full rounded-xl" />
        <Skeleton className="h-10 w-full rounded-lg" />
        <Skeleton className="h-10 w-2/3 rounded-lg" />
      </div>
    </div>
  );
}
