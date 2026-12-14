import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { MobileTabBar, SideNav } from "./nav";

/**
 * Three-column app frame: navigation, a reading column, and an optional rail.
 * `wide` drops the rail and lets the main column grow (the code reader).
 */
export function AppShell({ children, rail, wide = false }: { children: ReactNode; rail?: ReactNode; wide?: boolean }) {
  return (
    <div className="min-h-dvh">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-surface focus:px-3 focus:py-2"
      >
        Skip to content
      </a>
      <div className={cn("mx-auto flex w-full md:px-3", wide ? "max-w-[1680px]" : "max-w-[1265px]")}>
        <aside aria-label="Navigation" className={cn("hidden w-[76px] shrink-0 md:block", !wide && "xl:w-[260px]")}>
          <SideNav compact={wide} />
        </aside>
        <main
          id="main"
          className={cn(
            "min-h-dvh min-w-0 flex-1 pb-[calc(3.5rem+env(safe-area-inset-bottom))] md:border-x md:border-line md:pb-0",
            !wide && "max-w-[620px]",
          )}
        >
          {children}
        </main>
        {rail && !wide && (
          <aside aria-label="Discover" className="hidden w-[350px] shrink-0 pl-7 lg:block">
            <div className="sticky top-0 flex max-h-dvh flex-col gap-5 overflow-y-auto py-3 [scrollbar-width:none]">
              {rail}
            </div>
          </aside>
        )}
      </div>
      <MobileTabBar />
    </div>
  );
}
