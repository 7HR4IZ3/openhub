"use client";

import Link from "next/link";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="flex min-h-[60dvh] flex-col items-center justify-center px-6 text-center">
      <h1 className="font-serif text-[28px] font-semibold tracking-tight">Something went wrong</h1>
      <p className="mt-2 text-ink-2">The page couldn&apos;t load. It may be a temporary problem.</p>
      <div className="mt-6 flex gap-4 text-sm font-medium">
        <button type="button" onClick={reset} className="text-accent hover:underline">
          Try again
        </button>
        <Link href="/" className="text-ink-2 hover:underline">
          Go home
        </Link>
      </div>
    </main>
  );
}
