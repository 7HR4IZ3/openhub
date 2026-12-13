import { ChevronDownIcon } from "./action-icons";
import { cn } from "@/lib/utils";

/** Loads the next page of a list: an accent chevron, no words. */
export function ShowMore({
  onClick,
  label = "Show more",
  className,
}: {
  onClick: () => void;
  label?: string;
  className?: string;
}) {
  return (
    <div className={cn("flex justify-center py-3", className)}>
      <button
        type="button"
        onClick={onClick}
        aria-label={label}
        title={label}
        className="grid size-10 place-items-center rounded-full text-accent transition-colors hover:bg-accent-soft"
      >
        <ChevronDownIcon className="size-5" />
      </button>
    </div>
  );
}
