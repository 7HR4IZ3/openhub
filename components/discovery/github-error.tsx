import { GitHubError } from "@/lib/github";

export function GitHubErrorNote({ error }: { error: unknown }) {
  const message =
    error instanceof GitHubError ? error.message : "GitHub couldn't be reached. Try again in a moment.";
  return (
    <div className="px-6 py-14 text-center">
      <p className="font-serif text-xl">Can&apos;t load this right now</p>
      <p className="mx-auto mt-2 max-w-[44ch] text-sm text-ink-2">{message}</p>
    </div>
  );
}
