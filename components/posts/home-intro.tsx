"use client";

import Link from "next/link";
import { SearchGlyph } from "@/components/ui/nav-icons";
import { TourIcon } from "@/components/ui/action-icons";
import { Button } from "@/components/ui/button";
import { SignInLink, useViewer } from "@/components/shell/account";
import { GitHubNetworkCard } from "@/components/people/github-network";
import { PostComposer } from "./post-composer";

/** Top of the home feed: a composer and the GitHub network card when signed in, a short introduction when not. */
export function HomeIntro() {
  const { loading, viewer } = useViewer();
  if (loading) return <div className="h-[140px] border-b border-line" aria-hidden />;
  if (viewer) {
    return (
      <>
        <div className="border-b border-line px-4 py-3">
          <PostComposer onPosted={() => {}} />
        </div>
        <GitHubNetworkCard />
      </>
    );
  }
  return (
    <section className="border-b border-line px-4 py-8 sm:px-6">
      <h2 className="font-serif text-[30px] leading-[1.1] font-semibold tracking-[-0.02em] sm:text-[34px]">
        Read code. Talk about it.
      </h2>
      <p className="mt-3 max-w-[46ch] text-[15px] leading-relaxed text-ink-2">
        Find open-source projects, read their source, and discuss specific lines with the people who build them. Every
        post about code is pinned to the exact commit it quotes.
      </p>
      <div className="mt-5 flex flex-wrap gap-2">
        <SignInLink />
        <Button asChild variant="outline">
          <Link href="/explore">
            <SearchGlyph className="size-4" />
            Explore
          </Link>
        </Button>
        <Button asChild variant="outline">
          <Link href="/explore/tours">
            <TourIcon className="size-4" />
            Take a tour
          </Link>
        </Button>
      </div>
    </section>
  );
}
