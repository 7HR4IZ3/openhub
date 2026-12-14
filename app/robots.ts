import type { MetadataRoute } from "next";
import { CRAWL_DISALLOW, isIndexable, LINK_PREVIEW_BOTS, PREVIEW_DISALLOW, siteOrigin } from "@/lib/site";

/**
 * robots.txt: posts, people, collections and repository front pages are open; private and GitHub-heavy pages
 * aren't. Link-preview bots may also read embeds, so an embed link unfurls into the post's card.
 */
export default function robots(): MetadataRoute.Robots {
  // Preview deployments ask every crawler to stay away.
  if (!isIndexable()) return { rules: { userAgent: "*", disallow: "/" } };
  const origin = siteOrigin();
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow: CRAWL_DISALLOW },
      // A bot named here reads only its own group, so it repeats the rest.
      { userAgent: LINK_PREVIEW_BOTS, allow: "/", disallow: PREVIEW_DISALLOW },
    ],
    sitemap: `${origin}/sitemap.xml`,
  };
}
