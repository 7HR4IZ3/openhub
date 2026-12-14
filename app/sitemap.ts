import type { MetadataRoute } from "next";
import { siteOrigin } from "@/lib/site";

/**
 * The fixed public pages. Posts, people and collections are found through
 * links from these, so the sitemap needs no database read.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const origin = siteOrigin();
  return [
    { url: `${origin}/`, changeFrequency: "daily", priority: 1 },
    { url: `${origin}/explore`, changeFrequency: "hourly", priority: 0.8 },
    { url: `${origin}/explore/reads`, changeFrequency: "daily", priority: 0.6 },
    { url: `${origin}/explore/tours`, changeFrequency: "daily", priority: 0.7 },
  ];
}
