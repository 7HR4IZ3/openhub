import type { ReactNode } from "react";
import { AppShell } from "@/components/shell/app-shell";
import { RightRail } from "@/components/discovery/right-rail";

export default function SocialLayout({ children }: { children: ReactNode }) {
  return <AppShell rail={<RightRail />}>{children}</AppShell>;
}
