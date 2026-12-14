import type { Metadata } from "next";
import { fetchQuery } from "convex/nextjs";
import Link from "next/link";
import { notFound } from "next/navigation";
import { api } from "@/convex/_generated/api";
import { TourStep, type TourStepData } from "@/components/tours/tour-step";
import { convexAuthNextjsAccessToken } from "@/lib/convexAuth";
import { parseStepNumber } from "@/lib/tours";

type Params = { login: string; slug: string; n: string };
type Step = TourStepData;

/** The step as the viewer may see it; null for a missing step or a tour they can't see. */
async function load(params: Params): Promise<Step | null> {
  const n = parseStepNumber(params.n);
  if (n === null) return null;
  const token = (await convexAuthNextjsAccessToken().catch(() => null)) ?? undefined;
  const args = { login: decodeURIComponent(params.login), slug: decodeURIComponent(params.slug), n };
  return await fetchQuery(api.tours.step, args, { token }).catch(() => null);
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const p = await params;
  const step = await load(p);
  if (!step) return { title: "Tour" };
  return { title: `Step ${p.n} · ${step.tour.title}` };
}

/** `/u/<login>/c/<slug>/tour/<n>`: one step of a tour (F38), with its note beside it. */
export default async function TourStepPage({ params }: { params: Promise<Params> }) {
  const p = await params;
  if (parseStepNumber(p.n) === null) notFound();
  const step = await load(p);
  const home = `/u/${encodeURIComponent(decodeURIComponent(p.login))}/c/${encodeURIComponent(decodeURIComponent(p.slug))}`;
  if (!step) {
    return (
      <div className="px-6 py-20 text-center">
        <p className="font-serif text-xl">This step isn&apos;t available</p>
        <p className="mx-auto mt-2 max-w-[40ch] text-sm text-ink-2">
          The tour may be private, or it has fewer steps now.
        </p>
        <Link href={home} className="mt-4 inline-block text-sm font-medium text-accent hover:underline">
          Go to the tour
        </Link>
      </div>
    );
  }
  return <TourStep step={step} n={parseStepNumber(p.n)!} />;
}
