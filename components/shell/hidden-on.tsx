"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

function useOnPaths(paths: string[]): boolean {
  const pathname = usePathname() ?? "";
  return paths.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/** Renders its children except on the given paths (and the pages under them). */
export function HiddenOn({ paths, children }: { paths: string[]; children: ReactNode }) {
  return useOnPaths(paths) ? null : <>{children}</>;
}

/** Renders its children only on the given paths (and the pages under them). */
export function ShownOn({ paths, children }: { paths: string[]; children: ReactNode }) {
  return useOnPaths(paths) ? <>{children}</> : null;
}
