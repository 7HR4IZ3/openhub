import Link from "next/link";
import { Wordmark } from "@/components/ui/wordmark";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-6 text-center">
      <Link href="/" aria-label="OpenHub home">
        <Wordmark />
      </Link>
      <h1 className="mt-10 font-serif text-[30px] font-semibold tracking-tight">Nothing here</h1>
      <p className="mt-2 max-w-[40ch] text-ink-2">
        That page doesn&apos;t exist. If it was a repository, it may be private, renamed or deleted.
      </p>
      <Link href="/explore" className="mt-6 text-sm font-medium text-accent hover:underline">
        Explore repositories
      </Link>
    </main>
  );
}
