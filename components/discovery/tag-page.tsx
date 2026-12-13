import { Seeded } from "@/components/data/seeded";
import { api } from "@/convex/_generated/api";
import { seedPage, seedQuery } from "@/lib/seed";
import { POST_LIST_PAGE, type Seeds } from "@/lib/seed-key";
import type { TagKind } from "@/lib/source";
import { TagView } from "./tags";

async function tagSeeds(tag: string): Promise<Seeds> {
  const [summary, posts] = await Promise.all([
    seedQuery(api.tags.summary, { tag }),
    seedPage(api.tags.posts, { tag }, POST_LIST_PAGE),
  ]);
  return { ...summary, ...posts };
}

/** A topic or language page, preloaded on the server with its first posts. */
export function TagPage({ kind, name }: { kind: TagKind; name: string }) {
  return (
    <Seeded seeds={tagSeeds(`${kind === "topic" ? "t" : "l"}:${name}`)}>
      <TagView kind={kind} name={name} />
    </Seeded>
  );
}
