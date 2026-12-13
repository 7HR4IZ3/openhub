import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { MobileBars, SideNav } from "./nav";

/**
 * Three-column app frame: navigation, a reading column, and an optional rail.
 * `wide` drops the rail and lets the main column grow (the code reader).
 */
export function AppShell({
  children,
  rail,
  wide = false,
}: {
  children: ReactNode;
  rail?: ReactNode;
  wide?: boolean;
}) {
  return (
    <div className="min-h-dvh">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-surface focus:px-3 focus:py-2"
      >
        Skip to content
      </a>
      <MobileBars />
      <div
        className={cn(
          "mx-auto flex w-full gap-0 md:px-4",
          wide ? "max-w-[1600px]" : "max-w-[1240px]",
        )}
      >
        <aside className="hidden w-[72px] shrink-0 md:block xl:w-[244px]">
          <SideNav />
        </aside>
        <main
          id="main"
          className={cn(
            "min-w-0 flex-1 pb-24 md:border-x md:border-line md:pb-0",
            !wide && "max-w-[640px]",
          )}
        >
          {children}
        </main>
        {rail && !wide && (
          <aside className="hidden w-[320px] shrink-0 pl-8 lg:block">
            <div className="sticky top-0 flex max-h-dvh flex-col gap-6 overflow-y-auto py-4">{rail}</div>
          </aside>
        )}
      </div>
    </div>
  );
}

/** Sticky page header inside the main column. */
export function PageHeader({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "sticky top-14 z-20 border-b border-line bg-bg/90 px-4 backdrop-blur md:top-0",
        className,
      )}
    >
      {children}
    </div>
  );
}
