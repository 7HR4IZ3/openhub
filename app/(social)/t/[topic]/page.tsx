import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TagPage } from "@/components/discovery/tag-page";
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
  const topic = decode((await params).topic);
  if (!isValidTopic(topic)) return { title: topic };
  return {
    title: topic,
    description: `Posts about ${topic} on OpenHub.`,
    alternates: { types: { "application/rss+xml": [{ url: `/rss/t/${topic}`, title: `#${topic} on OpenHub` }] } },
  };
}

export default async function TopicPage({ params }: Props) {
  const topic = decode((await params).topic);
  if (!isValidTopic(topic)) notFound();
  return <TagPage kind="topic" name={topic} />;
}
