/**
 * The site's public address and what search engines and link previews
 * are told about it. Read on the server only.
 */

export const SITE_NAME = "OpenHub";
export const SITE_TAGLINE = "Somebody should read the code.";
export const SITE_TITLE = "OpenHub: somebody should read the code";
/** For pages without a description of their own, and the installed app. */
export const SITE_SUMMARY =
  "Somebody should read the code. Read open source and talk about the lines with the people who wrote them.";
export const SITE_DESCRIPTION =
  "A social network for reading code. Read any public repository, select the lines that matter, and talk about them with the people who wrote them.";

type SiteEnv = {
  NEXT_PUBLIC_SITE_URL?: string;
  VERCEL_ENV?: string;
  VERCEL_PROJECT_PRODUCTION_URL?: string;
  VERCEL_URL?: string;
};

/**
 * The origin that absolute links in metadata (share images, canonical
 * addresses, the sitemap) are built on. `NEXT_PUBLIC_SITE_URL` wins; on
 * Vercel, production uses the project's production domain and previews
 * their own deployment address; locally, port 3000.
 */
export function siteOrigin(env: SiteEnv = process.env as SiteEnv): string {
  const fromEnv = originOf(env.NEXT_PUBLIC_SITE_URL);
  if (fromEnv) return fromEnv;
  if (env.VERCEL_ENV === "production") {
    const production = originOf(env.VERCEL_PROJECT_PRODUCTION_URL);
    if (production) return production;
  }
  return originOf(env.VERCEL_URL) ?? "http://localhost:3000";
}

/** `https://host` for a bare host, the origin for a full URL, null for anything unusable. */
function originOf(value: string | undefined): string | null {
  const raw = value?.trim();
  if (!raw) return null;
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  if (!URL.canParse(withScheme)) return null;
  return new URL(withScheme).origin;
}

/** Whether search engines may index this deployment: production only, so previews stay out of results. */
export function isIndexable(env: SiteEnv = process.env as SiteEnv): boolean {
  return env.VERCEL_ENV === undefined || env.VERCEL_ENV === "production";
}

/**
 * Pages that are yours alone or that crawl GitHub on every visit. Kept out
 * of search: robots.txt asks crawlers to skip them, and the private ones
 * also answer with `X-Robots-Tag: noindex`.
 */
export const PRIVATE_PATHS = [
  "/compose",
  "/bookmarks",
  "/snippets",
  "/notifications",
  "/settings",
  "/admin",
  "/digest",
  "/signin",
];

export const CRAWL_DISALLOW = [
  ...PRIVATE_PATHS,
  "/api/",
  "/auth/",
  "/embed/",
  // A file, folder or comparison inside a repository: each visit reads
  // GitHub, and the code lives there anyway. Repository front pages stay open.
  "/repos/*/*/",
  "/posts/*/code/",
];

/** schema.org data for the landing page, so search results name the site. */
export function siteJsonLd(origin: string): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: SITE_NAME,
    alternateName: SITE_TITLE,
    url: `${origin}/`,
    description: SITE_DESCRIPTION,
    inLanguage: "en",
  };
}

/** JSON for a `<script type="application/ld+json">`, with `<` escaped so no value can close the tag. */
export function jsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

/**
 * What every page's `openGraph` repeats: Next.js replaces the whole object
 * from the root layout when a page sets its own, rather than merging it.
 */
export const OPEN_GRAPH_BASE = { siteName: SITE_NAME, locale: "en_US" } as const;

/** Plain text for a card: markdown marks dropped, whitespace folded, cut at `max`. */
export function cardText(text: string, max: number): string {
  const plain = text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*_`>#~]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return plain.length > max ? `${plain.slice(0, max - 1).trimEnd()}…` : plain;
}

/**
 * Link-preview crawlers that obey robots.txt. They may read embeds, which
 * carry a post's share card, so an embed link pasted on X or LinkedIn
 * unfurls; search crawlers still may not.
 */
export const LINK_PREVIEW_BOTS = ["Twitterbot", "facebookexternalhit", "LinkedInBot", "Slackbot", "Discordbot"];

/** What link-preview crawlers may not read: everything search crawlers may not, except embeds. */
export const PREVIEW_DISALLOW = CRAWL_DISALLOW.filter((p) => p !== "/embed/");
