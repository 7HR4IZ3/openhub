"use client";

import { usePathname } from "next/navigation";
import { OwnerSkeleton } from "@/components/owners/owner-skeleton";
import { RepoSkeleton } from "@/components/reader/repo-skeleton";

/** `/repos/<owner>` shows the owner's skeleton; anything deeper is a repository's. */
export default function Loading() {
  const parts = (usePathname() ?? "").split("/").filter(Boolean);
  return parts.length <= 2 ? <OwnerSkeleton /> : <RepoSkeleton />;
}
