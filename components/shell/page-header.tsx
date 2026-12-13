"use client";

import { ArrowLeftIcon } from "@radix-ui/react-icons";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { Avatar } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import { useViewer } from "./account";
import { useScrollHidden } from "./use-scroll-hidden";

export function BackButton({ fallback = "/" }: { fallback?: string }) {
  const router = useRouter();
  return (
    <button
      type="button"
      onClick={() => (window.history.length > 1 ? router.back() : router.push(fallback))}
      className="-ml-2 flex size-10 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-sunken active:bg-sunken"
      aria-label="Back"
    >
      <ArrowLeftIcon className="size-5" />
    </button>
  );
}

/** Signed-in avatar at the start of the phone header; opens the profile. */
function MobileAccount() {
  const { viewer } = useViewer();
  if (!viewer) return null;
  return (
    <Link href={`/u/${viewer.login}`} aria-label="Your profile" className="-ml-0.5 shrink-0 md:hidden">
      <Avatar src={viewer.avatarUrl} name={viewer.login} size={32} />
    </Link>
  );
}

/**
 * Sticky page header for the main column. On phones it is the only top bar:
 * it shows the account avatar (or a back button) and slides away on scroll.
 */
export function PageHeader({
  title,
  mobileTitle,
  subtitle,
  back,
  actions,
  children,
  className,
}: {
  title?: ReactNode;
  /** Replaces the title below 768px (the home page shows the wordmark). */
  mobileTitle?: ReactNode;
  subtitle?: ReactNode;
  /** Show a back button; the value is where to go without history. */
  back?: string;
  actions?: ReactNode;
  /** Extra rows under the title bar (search, tabs). */
  children?: ReactNode;
  className?: string;
}) {
  const hidden = useScrollHidden();
  return (
    <header
      className={cn(
        "sticky top-[env(safe-area-inset-top)] z-20 border-b border-line bg-bg/88 backdrop-blur-xl transition-transform duration-300",
        hidden && "max-md:-translate-y-full",
        className,
      )}
    >
      {(title || mobileTitle || back || actions) && (
        <div className="flex h-[53px] items-center gap-3 px-4">
          {back ? <BackButton fallback={back} /> : <MobileAccount />}
          <div className={cn("min-w-0 flex-1", mobileTitle && "max-md:flex max-md:justify-center")}>
            {mobileTitle && <div className="md:hidden">{mobileTitle}</div>}
            {title && (
              <h1
                className={cn(
                  "truncate font-serif text-[21px] leading-tight font-semibold tracking-[-0.01em]",
                  mobileTitle && "max-md:sr-only",
                )}
              >
                {title}
              </h1>
            )}
            {subtitle && <p className="truncate text-[13px] text-ink-3">{subtitle}</p>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
          {mobileTitle && !actions && <div className="w-8 md:hidden" aria-hidden />}
        </div>
      )}
      {children}
    </header>
  );
}
