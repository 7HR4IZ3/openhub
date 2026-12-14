import type { Metadata } from "next";
import { PageHeader } from "@/components/shell/page-header";
import { TourLibrary } from "@/components/tours/tour-list";
import { TourIcon } from "@/components/ui/action-icons";
import { Chip, ChipRow } from "@/components/ui/chips";
import { isTourArea, TOUR_AREAS } from "@/lib/tours";

export const metadata: Metadata = {
  title: "Tours",
  description:
    "Guided walks through well-known open-source codebases, one file at a time: compilers, databases, kernels, game engines and more.",
  alternates: { canonical: "/explore/tours" },
};

/** Every public tour (F38), optionally for one area (`?area=databases`). Open to everyone. */
export default async function ToursPage({ searchParams }: { searchParams: Promise<{ area?: string | string[] }> }) {
  const params = await searchParams;
  const area = isTourArea(params.area) ? params.area : null;
  const href = (a: string | null) => (a ? `/explore/tours?area=${a}` : "/explore/tours");

  return (
    <>
      <PageHeader
        back="/explore"
        title={
          <span className="flex items-center gap-2">
            <TourIcon className="size-5 shrink-0 text-accent" />
            Tours
          </span>
        }
        subtitle="Codebases explained one file at a time"
      />
      <ChipRow>
        <Chip href={href(null)} active={area === null}>
          All
        </Chip>
        {TOUR_AREAS.map((a) => (
          <Chip key={a.slug} href={href(a.slug)} active={area === a.slug}>
            {a.label}
          </Chip>
        ))}
      </ChipRow>
      <TourLibrary key={area ?? "all"} area={area} />
    </>
  );
}
