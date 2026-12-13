"use client";

import { useAuthActions } from "@convex-dev/auth/react";
import { DotsHorizontalIcon, GitHubLogoIcon } from "@radix-ui/react-icons";
import { useAction, useConvexAuth, useQuery } from "convex/react";
import { lazy } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { api } from "@/convex/_generated/api";
import { useServerSession } from "@/components/data/session";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { DeferredMenu } from "@/components/ui/deferred-menu";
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

const AccountMenu = lazy(() => import("./account-menu"));

/** Account control at the bottom of the desktop sidebar. */
export function AccountControl({ collapsed }: { collapsed?: boolean }) {
  const { loading, viewer } = useViewer();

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

  // The menu (and the menu library) loads when the button is first reached for.
  const content = (
    <>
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
    </>
  );
  return (
    <DeferredMenu
      menu={AccountMenu}
      props={{ viewer, collapsed: !!collapsed, content }}
      button={(on) => (
        <button
          type="button"
          className={cn(
            "flex w-full items-center gap-3 rounded-lg p-2 text-left hover:bg-sunken",
            collapsed && "justify-center",
          )}
          aria-label="Account menu"
          aria-haspopup="menu"
          {...on}
        >
          {content}
        </button>
      )}
    />
  );
}
