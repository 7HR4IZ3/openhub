"use client";

import { HomeIcon, MagnifyingGlassIcon, Pencil2Icon, PersonIcon } from "@radix-ui/react-icons";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ComponentType } from "react";
import { Avatar } from "@/components/ui/avatar";
import { Wordmark } from "@/components/ui/wordmark";
import { cn } from "@/lib/utils";
import { AccountControl, useViewer } from "./account";

type Item = { href: string; label: string; icon: ComponentType<{ className?: string }>; match: (p: string) => boolean };

function useItems(): Item[] {
  const { viewer } = useViewer();
  const items: Item[] = [
    { href: "/", label: "Home", icon: HomeIcon, match: (p) => p === "/" || p.startsWith("/posts") },
    {
      href: "/explore",
      label: "Explore",
      icon: MagnifyingGlassIcon,
      match: (p) => p.startsWith("/explore") || p.startsWith("/repos"),
    },
  ];
  if (viewer) {
    items.push({
      href: `/u/${viewer.login}`,
      label: "Profile",
      icon: PersonIcon,
      match: (p) => p === `/u/${viewer.login}`,
    });
  }
  return items;
}

/** Desktop and tablet sidebar. Collapses to icons below 1280px. */
export function SideNav() {
  const pathname = usePathname() ?? "/";
  const items = useItems();
  return (
    <div className="sticky top-0 flex h-dvh flex-col justify-between py-4">
      <div className="flex flex-col gap-1">
        <Link href="/" className="mb-4 flex h-11 items-center px-3 max-xl:justify-center" aria-label="OpenHub home">
          <Wordmark className="max-xl:hidden" />
          <Wordmark compact className="xl:hidden" />
        </Link>
        <nav aria-label="Primary" className="flex flex-col gap-1">
          {items.map((item) => {
            const active = item.match(pathname);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                title={item.label}
                className={cn(
                  "flex h-11 items-center gap-3 rounded-lg px-3 text-[15px] text-ink-2 hover:bg-sunken hover:text-ink max-xl:justify-center",
                  active && "font-semibold text-ink",
                )}
              >
                <item.icon className="size-5" />
                <span className="max-xl:sr-only">{item.label}</span>
              </Link>
            );
          })}
        </nav>
        <Link
          href="/compose"
          className="mt-4 flex h-11 items-center justify-center gap-2 rounded-lg bg-ink text-[15px] font-medium text-bg hover:bg-ink/85 max-xl:size-11 max-xl:self-center"
          title="Write a post"
        >
          <Pencil2Icon className="size-4" />
          <span className="max-xl:sr-only">Write</span>
        </Link>
      </div>
      <div className="max-xl:hidden">
        <AccountControl />
      </div>
      <div className="flex justify-center xl:hidden">
        <AccountControl collapsed />
      </div>
    </div>
  );
}

/** Phone header and tab bar. */
export function MobileBars() {
  const pathname = usePathname() ?? "/";
  const items = useItems();
  const { viewer } = useViewer();
  return (
    <>
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-bg/90 px-4 backdrop-blur md:hidden">
        <Link href="/" aria-label="OpenHub home">
          <Wordmark />
        </Link>
        {viewer ? (
          <Link href={`/u/${viewer.login}`} aria-label="Your profile">
            <Avatar src={viewer.avatarUrl} name={viewer.login} size={30} />
          </Link>
        ) : (
          <Link href="/signin" className="rounded-md px-3 py-2 text-sm font-medium text-accent">
            Sign in
          </Link>
        )}
      </header>
      <nav
        aria-label="Primary"
        className="fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-bg/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
      >
        {items.map((item) => {
          const active = item.match(pathname);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] text-ink-3",
                active && "text-ink",
              )}
            >
              <item.icon className="size-5" />
              {item.label}
            </Link>
          );
        })}
        <Link
          href="/compose"
          className="flex h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] text-ink-3"
        >
          <Pencil2Icon className="size-5" />
          Write
        </Link>
      </nav>
    </>
  );
}
