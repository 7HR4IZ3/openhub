import { MaintainerIcon } from "@/components/ui/action-icons";
import { roleLabel, type RepoRole } from "@/lib/roles";

/** Who the author is to the repository the post is about (F47): a shield, the words for screen readers and on hover. */
export function RoleBadge({ role, repo }: { role: RepoRole; repo: string }) {
  const label = roleLabel(role, repo);
  return (
    <span
      title={label}
      className={`inline-flex shrink-0 items-center ${role === "contributor" ? "text-ink-2" : "text-accent"}`}
    >
      <MaintainerIcon className="size-4" />
      <span className="sr-only">{label}</span>
    </span>
  );
}
