"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import type { ComponentType } from "react";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import {
  BellGlyph,
  BookmarkGlyph,
  GitHubGlyph,
  HomeGlyph,
  LibraryGlyph,
  PenGlyph,
  PersonGlyph,
  SearchGlyph,
} from "@/components/ui/nav-icons";
import { Wordmark } from "@/components/ui/wordmark";
import { isTourStepPath } from "@/lib/tours";
import { cn } from "@/lib/utils";
import { AccountControl, useViewer } from "./account";
import { useScrollHidden } from "./use-scroll-hidden";

type Item = {
  href: string;
  label: string;
  icon: ComponentType<{ active?: boolean; className?: string }>;
  match: (p: string) => boolean;
  /** Unread count shown on the icon. */
  badge?: number;
  /** Shown in the side nav only; phones reach it from the profile. */
  sideOnly?: boolean;
};

function useItems(): { items: Item[]; loading: boolean } {
  const { viewer, loading } = useViewer();
  const unread = useQuery(api.notifications.unreadCount, viewer ? {} : "skip") ?? 0;
  const items: Item[] = [
    {
      href: "/",
      label: "Home",
      icon: HomeGlyph,
      match: (p) => p === "/" || p.startsWith("/posts"),
    },
    {
      href: "/explore",
      label: "Explore",
      icon: SearchGlyph,
      match: (p) => p.startsWith("/explore") || p.startsWith("/repos"),
    },
  ];
  if (viewer) {
    items.push({
      href: "/notifications",
      label: "Notifications",
      icon: BellGlyph,
      match: (p) => p.startsWith("/notifications"),
      badge: unread,
    });
    items.push({
      href: "/bookmarks",
      label: "Bookmarks",
      icon: BookmarkGlyph,
      match: (p) => p.startsWith("/bookmarks"),
      sideOnly: true,
    });
    items.push({
      href: "/snippets",
      label: "Library",
      icon: LibraryGlyph,
      match: (p) => p.startsWith("/snippets"),
      sideOnly: true,
    });
    items.push({
      href: `/u/${viewer.login}`,
      label: "Profile",
      icon: PersonGlyph,
      match: (p) => p === `/u/${viewer.login}` || p.startsWith(`/u/${viewer.login}/`),
    });
  } else if (!loading) {
    items.push({
      href: "/signin",
      label: "Sign in",
      icon: GitHubGlyph,
      match: (p) => p === "/signin",
    });
  }
  return { items, loading };
}

/**
 * Desktop and tablet sidebar. Collapses to icons below 1280px, and always in
 * `compact` mode (the code reader, which needs the width).
 */
export function SideNav({ compact = false }: { compact?: boolean }) {
  const pathname = usePathname() ?? "/";
  const { items } = useItems();
  const sideItems = items.filter((i) => i.href !== "/signin");
  // Responsive classes, or their always-collapsed equivalents.
  const c = compact
    ? {
        center: "justify-center",
        full: "hidden",
        mark: "",
        label: "sr-only",
        pill: "size-12 self-center",
        glyph: "",
      }
    : {
        center: "max-xl:justify-center",
        full: "max-xl:hidden",
        mark: "xl:hidden",
        label: "max-xl:sr-only",
        pill: "max-xl:size-12 max-xl:self-center xl:mr-4",
        glyph: "xl:hidden",
      };
  return (
    <div className="sticky top-0 flex h-dvh flex-col justify-between py-3">
      <div className="flex flex-col gap-0.5">
        <Link
          href="/"
          className={cn("mb-3 flex h-12 items-center rounded-lg px-3 hover:bg-sunken", c.center)}
          aria-label="OpenHub home"
        >
          <Wordmark className={c.full} />
          <Wordmark compact className={c.mark} />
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
                  "group flex h-12 items-center gap-4 rounded-full px-3 text-[17px] text-ink-2 transition-colors hover:bg-sunken hover:text-ink",
                  c.center,
                  !compact && "xl:pr-6",
                  active && "font-semibold text-ink",
                )}
              >
                <span className={cn("relative shrink-0", active && "text-accent")}>
                  <item.icon active={active} className="size-[26px]" />
                  <Badge count={item.badge} />
                </span>
                <span className={c.label}>
                  {item.label}
                  {item.badge ? <span className="sr-only">, {item.badge} unread</span> : null}
                </span>
              </Link>
            );
          })}
        </nav>
        <Link
          href="/compose"
          className={cn(
            "mt-5 flex h-12 items-center justify-center gap-2 rounded-full bg-ink text-[15px] font-semibold text-bg transition-[background-color,transform] hover:bg-ink/85 active:scale-[0.98]",
            c.pill,
          )}
          title="Write a post"
        >
          <PenGlyph className={cn("size-5", c.glyph)} />
          <span className={c.label}>Write</span>
        </Link>
      </div>
      {!compact && (
        <div className="max-xl:hidden xl:mr-4">
          <AccountControl />
        </div>
      )}
      <div className={cn("flex justify-center", !compact && "xl:hidden")}>
        <AccountControl collapsed />
      </div>
    </div>
  );
}

function Badge({ count }: { count?: number }) {
  if (!count) return null;
  return (
    <span
      aria-hidden
      className="absolute -top-1.5 -right-2 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-accent px-1 text-[11px] leading-none font-semibold text-bg ring-2 ring-bg tabular-nums"
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}

const HIDE_TABS = ["/compose", "/signin"];
// Not on a tour's step page: its note sheet has Back and Next where the button would sit.
const FAB_ROUTES = (p: string) => (p === "/" || p.startsWith("/u/") || p.startsWith("/explore")) && !isTourStepPath(p);

/** Phone tab bar and floating Write button. Both slide away while scrolling down. */
/** A tab's icon: lit the moment it's tapped, while the page loads. */
function TabIcon({ item, active }: { item: Item; active: boolean }) {
  const { pending } = useLinkStatus();
  const on = active || pending;
  return (
    <span
      className={cn(
        "relative transition-[transform,color] duration-150 group-active:scale-90",
        on ? "text-accent" : "group-active:text-ink",
      )}
    >
      <item.icon active={on} className="size-[26px]" />
      <Badge count={item.badge} />
    </span>
  );
}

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
          {items
            .filter((item) => !item.sideOnly)
            .map((item) => {
              const active = item.match(pathname);
              return (
                <li key={item.href} className="flex-1">
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    onClick={(e) => {
                      // Like an app's tab bar: the current tab's button goes back to the top.
                      if (active && pathname === item.href && window.scrollY > 0) {
                        e.preventDefault();
                        window.scrollTo({ top: 0, behavior: "smooth" });
                      }
                    }}
                    className="group relative flex h-full items-center justify-center text-ink-2"
                  >
                    <TabIcon item={item} active={active} />
                    <span className="sr-only">{item.label}</span>
                    {item.badge ? <span className="sr-only">, {item.badge} unread</span> : null}
                  </Link>
                </li>
              );
            })}
        </ul>
      </nav>
    </>
  );
}
