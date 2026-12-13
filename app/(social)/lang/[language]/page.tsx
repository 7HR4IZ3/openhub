import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TagPage } from "@/components/discovery/tag-page";
import { isValidLanguage } from "@/lib/source";

/** A route segment as text; a malformed escape is left as it is. */
function decode(segment: string): string {
  try {
    return decodeURIComponent(segment).toLowerCase();
  } catch {
    return segment.toLowerCase();
  }
}

type Props = { params: Promise<{ language: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { language } = await params;
  return { title: decode(language) };
}

export default async function LanguagePage({ params }: Props) {
  const language = decode((await params).language);
  if (!isValidLanguage(language)) notFound();
  return <TagPage kind="language" name={language} />;
}
