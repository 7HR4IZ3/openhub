"use client";

import { Suspense, useState, type ComponentType, type LazyExoticComponent, type ReactElement } from "react";

/** Props a deferred menu receives besides its own: when the tap that loaded it happened. */
export type DeferredProps = { openedAt: number | null };

export type DeferredHandlers = {
  onPointerEnter: () => void;
  onClick: (e: { timeStamp: number }) => void;
};

/**
 * A menu whose code loads when someone reaches for it. Until then `button`
 * renders a plain button that looks the same; hovering starts the download,
 * and a tap (or Enter) loads the menu and opens it at once. Keeps menu
 * libraries and their mutations out of pages that only show the button.
 */
export function DeferredMenu<P extends object>({
  menu: Menu,
  props,
  button,
}: {
  menu: LazyExoticComponent<ComponentType<P & DeferredProps>>;
  props: P;
  button: (handlers: DeferredHandlers) => ReactElement;
}) {
  const [load, setLoad] = useState<null | "warm" | { openedAt: number }>(null);
  const stub = button({
    onPointerEnter: () => setLoad((l) => l ?? "warm"),
    // The tap's own time (epoch ms): menus use it for time windows, like the edit window.
    onClick: (e) => setLoad({ openedAt: performance.timeOrigin + e.timeStamp }),
  });
  if (!load) return stub;
  const menuProps = { ...props, openedAt: load === "warm" ? null : load.openedAt } as P & DeferredProps;
  return (
    <Suspense fallback={stub}>
      <Menu {...menuProps} />
    </Suspense>
  );
}
