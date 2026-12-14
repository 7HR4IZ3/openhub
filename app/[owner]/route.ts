import { notFound, redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { swapTarget } from "@/lib/source";

// The GitHub URL swap for an account (F52, F53): `https://<openhub>/<owner>`
// opens `/repos/<owner>`. OpenHub's own routes are static and win over this.
export function GET(request: NextRequest): never {
  const target = swapTarget(request.nextUrl.pathname);
  if (!target) notFound();
  redirect(target);
}
