import { notFound, redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { swapTarget } from "@/lib/source";

// The GitHub URL swap (F52): `https://<openhub>/<owner>/<repo>/blob/<ref>/<path>`
// redirects to the reader. OpenHub's own routes are static, so they win over
// this catch-all. The `Location` carries no fragment, so the browser keeps
// the link's `#L10-L20`. Nothing is fetched here: the reader decides whether
// the repository exists and is public.
export function GET(request: NextRequest): never {
  const target = swapTarget(request.nextUrl.pathname);
  if (!target) notFound();
  redirect(target);
}
