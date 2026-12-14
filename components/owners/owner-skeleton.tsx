import { Skeleton } from "@/components/ui/skeleton";

const WIDTHS = ["w-40", "w-28", "w-52", "w-36", "w-24", "w-44"];

/** An owner's page loading (F53): header, tabs and repository rows. */
export function OwnerSkeleton() {
  return (
    <div role="status" aria-label="Loading" className="mx-auto w-full max-w-[1012px]">
      <div className="border-b border-line px-4 pt-5 pb-5">
        <div className="flex items-start gap-4">
          <Skeleton className="size-14 shrink-0 rounded-full sm:size-[72px]" />
          <div className="min-w-0 flex-1">
            <Skeleton className="h-7 w-48 max-w-[70%]" />
            <Skeleton className="mt-2 h-4 w-24" />
          </div>
        </div>
        <Skeleton className="mt-4 h-4 w-[min(32rem,90%)]" />
        <div className="mt-3 flex gap-4">
          <Skeleton className="h-3.5 w-24" />
          <Skeleton className="h-3.5 w-32" />
          <Skeleton className="h-3.5 w-28" />
        </div>
      </div>
      <div className="flex h-12 items-center gap-6 border-b border-line px-6">
        <Skeleton className="h-3.5 w-16" />
        <Skeleton className="h-3.5 w-24" />
        <Skeleton className="h-3.5 w-20" />
      </div>
      <ul>
        {WIDTHS.map((w, i) => (
          <li key={i} className="border-b border-line px-4 py-4">
            <Skeleton className={`h-4 ${w}`} />
            <Skeleton className="mt-2 h-3.5 w-[min(28rem,85%)]" />
            <Skeleton className="mt-2 h-3 w-32" />
          </li>
        ))}
      </ul>
    </div>
  );
}
