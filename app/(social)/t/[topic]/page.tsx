import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TagView } from "@/components/discovery/tags";
import { isValidTopic } from "@/lib/source";

/** A route segment as text; a malformed escape is left as it is. */
function decode(segment: string): string {
  try {
    return decodeURIComponent(segment).toLowerCase();
  } catch {
    return segment.toLowerCase();
  }
}

type Props = { params: Promise<{ topic: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { topic } = await params;
  return { title: decode(topic) };
}

export default async function TopicPage({ params }: Props) {
  const topic = decode((await params).topic);
  if (!isValidTopic(topic)) notFound();
  return <TagView kind="topic" name={topic} />;
}
