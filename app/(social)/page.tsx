import { Seeded } from "@/components/data/seeded";
import { HomeFeed } from "@/components/posts/home-feed";
import { api } from "@/convex/_generated/api";
import { bucketOf } from "@/convex/ranking";
import { seedQuery } from "@/lib/seed";
import { FOR_YOU_STEP } from "@/lib/seed-key";

/** The ranking bucket for this visit: one per page load keeps the order stable while reading. */
function currentBucket() {
  return bucketOf(Date.now());
}

export default function HomePage() {
  const bucket = currentBucket();
  return (
    <Seeded seeds={seedQuery(api.feeds.forYou, { bucket, limit: FOR_YOU_STEP })}>
      <HomeFeed bucket={bucket} />
    </Seeded>
  );
}
