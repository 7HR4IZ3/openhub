"use client";

import { useAuthActions } from "@convex-dev/auth/react";
import * as Menu from "@radix-ui/react-dropdown-menu";
import {
  DotsHorizontalIcon,
  ExitIcon,
  GearIcon,
  GitHubLogoIcon,
  LockClosedIcon,
  Pencil1Icon,
  PersonIcon,
} from "@radix-ui/react-icons";
import { useAction, useConvexAuth, useQuery } from "convex/react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { api } from "@/convex/_generated/api";
import { useServerSession } from "@/components/data/session";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function useViewer() {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const live = useQuery(api.users.viewer, isAuthenticated ? {} : "skip");
  // What the server rendered for stands in until the browser's own check
  // finishes, so pages hydrate complete instead of as placeholders.
  const session = useServerSession();
  if (live !== undefined) return { loading: false, viewer: live };
  if (session !== null && (isLoading || isAuthenticated)) return { loading: false, viewer: session.viewer };
  return { loading: isLoading || isAuthenticated, viewer: null };
}

export function SignInLink({ className, label = "Sign in with GitHub" }: { className?: string; label?: string }) {
  const pathname = usePathname();
  const next = pathname && pathname !== "/signin" ? `?next=${encodeURIComponent(pathname)}` : "";
  return (
    <Button asChild className={className}>
      <Link href={`/signin${next}`}>
        <GitHubLogoIcon />
        {label}
      </Link>
    </Button>
  );
}

/** Forgets your GitHub token, signs out and refreshes server-rendered pages. */
export function useSignOut() {
  const { signOut } = useAuthActions();
  const disconnect = useAction(api.githubTokens.disconnect);
  const router = useRouter();
  return async () => {
    await disconnect({}).catch(() => null);
    await signOut();
    router.refresh();
  };
}

/** Account control at the bottom of the desktop sidebar. */
export function AccountControl({ collapsed }: { collapsed?: boolean }) {
  const { loading, viewer } = useViewer();
  const signOut = useSignOut();

  if (loading) return <div className="h-12 animate-pulse rounded-lg bg-sunken" aria-hidden />;
  if (!viewer) {
    return collapsed ? (
      <Button asChild size="icon" variant="outline" aria-label="Sign in with GitHub">
        <Link href="/signin">
          <GitHubLogoIcon />
        </Link>
      </Button>
    ) : (
      <SignInLink className="w-full" />
    );
  }

  return (
    <Menu.Root>
      <Menu.Trigger
        className={cn(
          "flex w-full items-center gap-3 rounded-lg p-2 text-left hover:bg-sunken",
          collapsed && "justify-center",
        )}
        aria-label="Account menu"
      >
        <Avatar src={viewer.avatarUrl} name={viewer.login} size={32} />
        {!collapsed && (
          <>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{viewer.name ?? viewer.login}</span>
              <span className="block truncate text-xs text-ink-3">@{viewer.login}</span>
            </span>
            <DotsHorizontalIcon className="text-ink-3" />
          </>
        )}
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
