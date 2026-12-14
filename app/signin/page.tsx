import type { Metadata } from "next";
import Link from "next/link";
import { SignInPanel } from "@/components/shell/sign-in-panel";
import { Wordmark } from "@/components/ui/wordmark";

export const metadata: Metadata = { title: "Sign in" };

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-6 py-16">
      <Link href="/" aria-label="OpenHub home">
        <Wordmark />
      </Link>
      <h1 className="mt-10 text-center font-serif text-[32px] leading-tight font-semibold tracking-[-0.02em]">
        Sign in to join the conversation
      </h1>
      <p className="mt-3 mb-8 max-w-[42ch] text-center text-[15px] text-ink-2">
        OpenHub uses your GitHub identity. It reads your profile and email address, and only ever reads public code,
        never your private repositories.
      </p>
      <SignInPanel next={next ?? null} />
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- a full load, so the proxy can set the browse cookie */}
      <a href="/?browse" className="mt-7 py-1 text-sm text-ink-3 hover:text-ink">
        Keep browsing without an account
      </a>
    </main>
  );
}
