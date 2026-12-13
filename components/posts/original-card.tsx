import { CodeIcon } from "@/components/ui/action-icons";
import { CodeSnippet } from "./code-snippet";
import { CardActions, CardMeta } from "./source-card";
import { ORIGINAL_LABEL, type OriginalCode } from "@/lib/source";
import { cn } from "@/lib/utils";

/**
 * The author's own code (F30): the same frame as a quoted excerpt, with a
 * title instead of a file and a "Not from a repository" pill instead of
 * links to GitHub, a commit or a licence.
 */
export function OriginalCard({
  original,
  collapseAfter = 14,
  className,
  actions,
}: {
  original: OriginalCode;
  collapseAfter?: number;
  className?: string;
  /** Buttons at the end of the header (Write's edit and remove). */
  actions?: React.ReactNode;
}) {
  const lines = original.code.split("\n").length;
  const meta = (
    <>
      <span>
        {lines} {lines === 1 ? "line" : "lines"}
      </span>
      {original.language !== "text" && <span>{original.language}</span>}
    </>
  );
  return (
    <figure className={cn("overflow-hidden rounded-xl border border-line bg-surface", className)}>
      <figcaption className="flex items-center gap-2 border-b border-line px-3 py-2 text-[13px]">
        <CodeIcon className="size-4 shrink-0 text-ink-3" />
        <span className="min-w-0 flex-1 truncate font-medium">{original.title ?? "Untitled"}</span>
        <CardMeta place="header">{meta}</CardMeta>
        <span
          className="shrink-0 rounded-full border border-line-strong px-2 py-px text-[11px] font-medium whitespace-nowrap text-ink-2"
          title="The author's own code, not quoted from a repository"
        >
          {ORIGINAL_LABEL}
        </span>
        <CardActions>{actions}</CardActions>
      </figcaption>
      <CodeSnippet code={original.code} language={original.language} collapseAfter={collapseAfter} />
      <CardMeta place="footer">{meta}</CardMeta>
    </figure>
  );
}
