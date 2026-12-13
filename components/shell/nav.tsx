"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ComponentType } from "react";
import { GitHubGlyph, HomeGlyph, PenGlyph, PersonGlyph, SearchGlyph } from "@/components/ui/nav-icons";
import { Wordmark } from "@/components/ui/wordmark";
import { cn } from "@/lib/utils";
import { AccountControl, useViewer } from "./account";
import { useScrollHidden } from "./use-scroll-hidden";

type Item = {
  href: string;
  label: string;
  icon: ComponentType<{ active?: boolean; className?: string }>;
  match: (p: string) => boolean;
};

function useItems(): { items: Item[]; loading: boolean } {
  const { viewer, loading } = useViewer();
  const items: Item[] = [
    { href: "/", label: "Home", icon: HomeGlyph, match: (p) => p === "/" || p.startsWith("/posts") },
    {
      href: "/explore",
      label: "Explore",
      icon: SearchGlyph,
      match: (p) => p.startsWith("/explore") || p.startsWith("/repos"),
    },
  ];
  if (viewer) {
    items.push({
      href: `/u/${viewer.login}`,
      label: "Profile",
      icon: PersonGlyph,
      match: (p) => p === `/u/${viewer.login}`,
    });
  } else if (!loading) {
    items.push({ href: "/signin", label: "Sign in", icon: GitHubGlyph, match: (p) => p === "/signin" });
  }
  return { items, loading };
}

/** Desktop and tablet sidebar. Collapses to icons below 1280px. */
export function SideNav() {
  const pathname = usePathname() ?? "/";
  const { items } = useItems();
  const sideItems = items.filter((i) => i.href !== "/signin");
  return (
    <div className="sticky top-0 flex h-dvh flex-col justify-between py-3">
      <div className="flex flex-col gap-0.5">
        <Link
          href="/"
          className="mb-3 flex h-12 items-center rounded-lg px-3 hover:bg-sunken max-xl:justify-center"
          aria-label="OpenHub home"
        >
          <Wordmark className="max-xl:hidden" />
          <Wordmark compact className="xl:hidden" />
        </Link>
        <nav aria-label="Primary" className="flex flex-col gap-0.5">
          {sideItems.map((item) => {
            const active = item.match(pathname);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                title={item.label}
                className={cn(
                  "group flex h-12 items-center gap-4 rounded-full px-3 text-[17px] text-ink transition-colors hover:bg-sunken max-xl:justify-center xl:pr-6",
                  active && "font-semibold",
                )}
              >
                <item.icon active={active} className="size-[26px] shrink-0" />
                <span className="max-xl:sr-only">{item.label}</span>
              </Link>
            );
          })}
        </nav>
        <Link
          href="/compose"
          className="mt-5 flex h-12 items-center justify-center gap-2 rounded-full bg-ink text-[15px] font-semibold text-bg transition-[background-color,transform] hover:bg-ink/85 active:scale-[0.98] max-xl:size-12 max-xl:self-center xl:mr-4"
          title="Write a post"
        >
          <PenGlyph className="size-5 xl:hidden" />
          <span className="max-xl:sr-only">Write</span>
        </Link>
      </div>
      <div className="max-xl:hidden xl:mr-4">
        <AccountControl />
      </div>
      <div className="flex justify-center xl:hidden">
        <AccountControl collapsed />
      </div>
    </div>
  );
}

const HIDE_TABS = ["/compose", "/signin"];
const FAB_ROUTES = (p: string) => p === "/" || p.startsWith("/u/") || p.startsWith("/explore");

/** Phone tab bar and floating Write button. Both slide away while scrolling down. */
export function MobileTabBar() {
  const pathname = usePathname() ?? "/";
  const { items } = useItems();
  const hidden = useScrollHidden();
  const { viewer } = useViewer();
  if (HIDE_TABS.some((p) => pathname.startsWith(p))) return null;

  return (
    <>
      {viewer && FAB_ROUTES(pathname) && (
        <Link
          href="/compose"
          aria-label="Write a post"
          className={cn(
            "fixed right-4 z-30 flex size-14 items-center justify-center rounded-full bg-ink text-bg shadow-[0_6px_20px_rgba(0,0,0,0.18)] transition-[transform,opacity] duration-300 active:scale-95 md:hidden",
            "bottom-[calc(4.25rem+env(safe-area-inset-bottom))]",
            hidden && "translate-y-[4.5rem] opacity-0",
          )}
        >
          <PenGlyph className="size-6" />
        </Link>
      )}
      <nav
        aria-label="Primary"
        className={cn(
          "fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bg/92 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl transition-transform duration-300 md:hidden",
          hidden && "translate-y-full",
        )}
      >
        <ul className="mx-auto flex h-14 max-w-md items-stretch">
          {items.map((item) => {
            const active = item.match(pathname);
            return (
              <li key={item.href} className="flex-1">
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "relative flex h-full flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium text-ink-3 transition-colors active:text-ink",
                    active && "text-ink",
                  )}
                >
                  <item.icon active={active} className="size-6" />
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}
