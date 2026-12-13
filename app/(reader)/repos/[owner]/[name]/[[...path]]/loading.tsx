import { Skeleton } from "@/components/ui/skeleton";

const WIDTHS = ["w-40", "w-28", "w-52", "w-36", "w-24", "w-44", "w-32", "w-48"];

/** Only the content pane loads; the header and file tree stay on screen. */
export default function Loading() {
  return (
    <div role="status" aria-label="Loading">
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
  );
}
