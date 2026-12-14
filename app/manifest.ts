import type { MetadataRoute } from "next";
import { SITE_SUMMARY } from "@/lib/site";

/**
 * Lets phones and desktops install OpenHub as an app: its own window, the
 * home screen icon, and a quick jump to Write.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "OpenHub",
    short_name: "OpenHub",
    description: SITE_SUMMARY,
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#faf9f6",
    theme_color: "#faf9f6",
    categories: ["developer", "social"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Write a post", short_name: "Write", url: "/compose" },
      { name: "Explore", url: "/explore" },
      { name: "Notifications", url: "/notifications" },
    ],
  };
}
