import { Suspense, type ReactNode } from "react";
import type { Seeds } from "@/lib/seed-key";
import { SeedProvider } from "./seed";

/**
 * Renders `children` with data the server loaded (`seedQuery`, `seedPage`),
 * so the first HTML already holds posts. Until the data is in, the same
 * views render unseeded and load in the browser as before, so a slow query
 * never holds up the page or a navigation.
 */
export function Seeded({ seeds, children }: { seeds: Promise<Seeds>; children: ReactNode }) {
  return (
    <Suspense fallback={children}>
      <WithSeeds seeds={seeds}>{children}</WithSeeds>
    </Suspense>
  );
}

async function WithSeeds({ seeds, children }: { seeds: Promise<Seeds>; children: ReactNode }) {
  return <SeedProvider seeds={await seeds}>{children}</SeedProvider>;
}
