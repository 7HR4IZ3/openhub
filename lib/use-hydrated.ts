import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/**
 * False while the server renders and while the browser hydrates, true after.
 * Use it for anything in the reader's own time zone or locale, such as a
 * `toLocaleString()` tooltip: the server's would differ, and React keeps the
 * server's attribute on hydration.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}
