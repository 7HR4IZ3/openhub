import { Skeleton } from "@/components/ui/skeleton";

const WIDTHS = ["w-40", "w-28", "w-52", "w-36", "w-24", "w-44", "w-32", "w-48"];

/** First visit to a repository: header, tree and content all load together. */
export default function Loading() {
  return (
    <div role="status" aria-label="Loading repository">
      <div className="border-b border-line px-4 pt-4 pb-4 md:px-6 md:pt-5">
        <div className="flex items-center gap-2.5">
          <Skeleton className="size-7" />
          <Skeleton className="h-7 w-56 max-w-[60%]" />
        </div>
        <Skeleton className="mt-3 h-4 w-[min(32rem,90%)]" />
        <div className="mt-3 flex gap-4">
          <Skeleton className="h-3.5 w-12" />
          <Skeleton className="h-3.5 w-16" />
          <Skeleton className="h-3.5 w-24" />
        </div>
      </div>
      <div className="lg:grid lg:grid-cols-[280px_minmax(0,1fr)]">
        <div className="hidden space-y-3 border-r border-line p-4 lg:block">
          {WIDTHS.map((w, i) => (
            <Skeleton key={i} className={`h-3 ${w}`} />
          ))}
        </div>
        <div>
          <div className="flex h-11 items-center border-b border-line px-4 md:px-6">
            <Skeleton className="h-3.5 w-48" />
          </div>
          <ul>
            {WIDTHS.map((w, i) => (
              <li key={i} className="flex items-center gap-3 border-b border-line px-4 py-3 md:px-6">
                <Skeleton className="size-4" />
                <Skeleton className={`h-3.5 ${w}`} />
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
