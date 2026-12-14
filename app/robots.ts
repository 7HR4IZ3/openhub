import type { MetadataRoute } from "next";
import { CRAWL_DISALLOW, isIndexable, siteOrigin } from "@/lib/site";

/** robots.txt: posts, people, collections and repository front pages are open; private and GitHub-heavy pages aren't. */
export default function robots(): MetadataRoute.Robots {
  // Preview deployments ask every crawler to stay away.
  if (!isIndexable()) return { rules: { userAgent: "*", disallow: "/" } };
  const origin = siteOrigin();
  return {
    rules: { userAgent: "*", allow: "/", disallow: CRAWL_DISALLOW },
    sitemap: `${origin}/sitemap.xml`,
  };
}
