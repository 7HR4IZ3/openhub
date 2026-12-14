"use client";

import * as Menu from "@radix-ui/react-dropdown-menu";
import { BellIcon, ExitIcon, GearIcon, LockClosedIcon, Pencil1Icon, PersonIcon } from "@radix-ui/react-icons";
import Link from "next/link";
import type { ReactNode } from "react";
import type { DeferredProps } from "@/components/ui/deferred-menu";
import { cn } from "@/lib/utils";
import { useSignOut } from "./account";

/** The desktop sidebar's account menu, loaded when its button is first reached for. */
export default function AccountMenu({
  viewer,
  collapsed,
  content,
  openedAt,
}: {
  viewer: { login: string; role: string };
  collapsed: boolean;
  content: ReactNode;
} & DeferredProps) {
  const signOut = useSignOut();
  return (
    <Menu.Root defaultOpen={openedAt !== null}>
      <Menu.Trigger
        className={cn(
          "flex w-full items-center gap-3 rounded-lg p-2 text-left hover:bg-sunken",
          collapsed && "justify-center",
        )}
        aria-label="Account menu"
      >
        {content}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          side="top"
          align="start"
          sideOffset={6}
          className="z-50 min-w-52 rounded-lg border border-line bg-surface p-1 shadow-[0_8px_30px_rgba(0,0,0,0.08)]"
        >
          <Menu.Item asChild>
            <Link
              href={`/u/${viewer.login}`}
              className="flex items-center gap-2 rounded-md px-3 py-2 text-sm outline-none data-highlighted:bg-sunken"
            >
              <PersonIcon /> Your profile
            </Link>
          </Menu.Item>
          <Menu.Item asChild>
            <Link
              href="/settings/profile"
              className="flex items-center gap-2 rounded-md px-3 py-2 text-sm outline-none data-highlighted:bg-sunken"
            >
              <Pencil1Icon /> Edit profile
            </Link>
          </Menu.Item>
          <Menu.Item asChild>
            <Link
              href="/settings/privacy"
              className="flex items-center gap-2 rounded-md px-3 py-2 text-sm outline-none data-highlighted:bg-sunken"
            >
              <GearIcon /> Privacy settings
            </Link>
          </Menu.Item>
          <Menu.Item asChild>
            <Link
              href="/settings/alerts"
              className="flex items-center gap-2 rounded-md px-3 py-2 text-sm outline-none data-highlighted:bg-sunken"
            >
              <BellIcon /> Alerts
            </Link>
          </Menu.Item>
          {viewer.role !== "user" && (
            <Menu.Item asChild>
              <Link
                href="/admin/reports"
                className="flex items-center gap-2 rounded-md px-3 py-2 text-sm outline-none data-highlighted:bg-sunken"
              >
                <LockClosedIcon /> Moderation
              </Link>
            </Menu.Item>
          )}
          <Menu.Item
            onSelect={signOut}
            className="flex cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-sm outline-none data-highlighted:bg-sunken"
          >
            <ExitIcon /> Sign out
          </Menu.Item>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
