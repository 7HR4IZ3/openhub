import type { ReactNode } from "react";
import { AppShell } from "@/components/shell/app-shell";

export default function ReaderLayout({ children }: { children: ReactNode }) {
  return <AppShell wide>{children}</AppShell>;
}
