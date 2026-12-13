import type { Metadata } from "next";
import { HiddenPicks, ReadablePicks } from "@/components/discovery/readable-picks";
import { PageHeader } from "@/components/shell/page-header";
import { BookIcon } from "@/components/ui/action-icons";
import { Chip, ChipRow } from "@/components/ui/chips";
import { PICK_LANGUAGES } from "@/lib/source";

export const metadata: Metadata = { title: "Good first reads" };

/** Every readable pick (F40), optionally for one language (`?lang=rust`). */
export default async function ReadsPage({ searchParams }: { searchParams: Promise<{ lang?: string | string[] }> }) {
  const params = await searchParams;
  const raw = typeof params.lang === "string" ? params.lang.toLowerCase() : "";
  const lang = PICK_LANGUAGES.includes(raw) ? raw : null;
  const href = (l: string | null) => (l ? `/explore/reads?lang=${encodeURIComponent(l)}` : "/explore/reads");

  return (
    <>
      <PageHeader
        back="/explore"
        title={
          <span className="flex items-center gap-2">
            <BookIcon className="size-5 shrink-0 text-accent" />
            Good first reads
          </span>
        }
        subtitle="Small, tidy public repositories, picked each day"
      />
      <ChipRow>
        <Chip href={href(null)} active={lang === null}>
          Any
        </Chip>
        {PICK_LANGUAGES.map((l) => (
          <Chip key={l} href={href(l)} active={lang === l}>
            {l}
          </Chip>
        ))}
      </ChipRow>
      <ReadablePicks language={lang} title={false} />
      <HiddenPicks />
    </>
  );
}
