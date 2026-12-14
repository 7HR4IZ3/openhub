import { describe, expect, it } from "vitest";
import robots from "@/app/robots";
import {
  CRAWL_DISALLOW,
  LINK_PREVIEW_BOTS,
  PREVIEW_DISALLOW,
  isIndexable,
  jsonLd,
  PRIVATE_PATHS,
  siteJsonLd,
  siteOrigin,
} from "@/lib/site";

describe("siteOrigin", () => {
  it("prefers NEXT_PUBLIC_SITE_URL, reduced to its origin", () => {
    expect(siteOrigin({ NEXT_PUBLIC_SITE_URL: "https://openhub.dev/some/path/", VERCEL_URL: "x.vercel.app" })).toBe(
      "https://openhub.dev",
    );
  });

  it("adds https to a bare host", () => {
    expect(siteOrigin({ NEXT_PUBLIC_SITE_URL: "openhub.dev" })).toBe("https://openhub.dev");
  });

  it("uses the production domain in production and the deployment address in previews", () => {
    const env = { VERCEL_PROJECT_PRODUCTION_URL: "openhub-mocha.vercel.app", VERCEL_URL: "openhub-abc123.vercel.app" };
    expect(siteOrigin({ ...env, VERCEL_ENV: "production" })).toBe("https://openhub-mocha.vercel.app");
    expect(siteOrigin({ ...env, VERCEL_ENV: "preview" })).toBe("https://openhub-abc123.vercel.app");
  });

  it("ignores unusable values and falls back to localhost", () => {
    expect(siteOrigin({ NEXT_PUBLIC_SITE_URL: "   " })).toBe("http://localhost:3000");
    expect(siteOrigin({ NEXT_PUBLIC_SITE_URL: "https://" })).toBe("http://localhost:3000");
    expect(siteOrigin({})).toBe("http://localhost:3000");
  });
});

describe("isIndexable", () => {
  it("indexes production and local builds, never previews", () => {
    expect(isIndexable({ VERCEL_ENV: "production" })).toBe(true);
    expect(isIndexable({})).toBe(true);
    expect(isIndexable({ VERCEL_ENV: "preview" })).toBe(false);
    expect(isIndexable({ VERCEL_ENV: "development" })).toBe(false);
  });
});

describe("crawl rules", () => {
  it("keeps private pages and GitHub-heavy pages out", () => {
    for (const path of ["/compose", "/notifications", "/settings", "/api/", "/embed/", "/repos/*/*/"]) {
      expect(CRAWL_DISALLOW).toContain(path);
    }
    expect(PRIVATE_PATHS.every((p) => CRAWL_DISALLOW.includes(p))).toBe(true);
  });

  // As crawlers read a rule: a prefix, where * stands for any run of characters.
  const blocked = (path: string) =>
    CRAWL_DISALLOW.some((rule) =>
      new RegExp(
        `^${rule
          .split("*")
          .map((part) => part.replace(/[.?+^$()[\]{}|\\]/g, "\\$&"))
          .join(".*")}`,
      ).test(path),
    );

  it("leaves posts, people, explore and repository front pages open", () => {
    for (const path of ["/", "/posts/abc", "/u/ana", "/u/ana/c/reads", "/explore", "/repos/ana", "/repos/ana/tempo"]) {
      expect(blocked(path), path).toBe(false);
    }
  });

  it("blocks files inside a repository and the private pages", () => {
    for (const path of [
      "/repos/ana/tempo/blob/main/src/parse.ts",
      "/compose/drafts",
      "/settings/profile",
      "/api/views",
    ]) {
      expect(blocked(path), path).toBe(true);
    }
  });
});

describe("jsonLd", () => {
  it("describes the site at its origin", () => {
    const data = siteJsonLd("https://openhub.dev");
    expect(data["@type"]).toBe("WebSite");
    expect(data.url).toBe("https://openhub.dev/");
  });

  it("escapes < so a value can't close the script tag", () => {
    const out = jsonLd({ name: "</script><script>alert(1)</script>" });
    expect(out).not.toContain("<");
    expect(JSON.parse(out)).toEqual({ name: "</script><script>alert(1)</script>" });
  });
});

describe("link-preview crawlers", () => {
  it("may read embeds, which search crawlers may not, and nothing else that is closed", () => {
    expect(LINK_PREVIEW_BOTS).toContain("Twitterbot");
    expect(PREVIEW_DISALLOW).not.toContain("/embed/");
    expect(CRAWL_DISALLOW.filter((p) => !PREVIEW_DISALLOW.includes(p))).toEqual(["/embed/"]);
  });

  it("get their own group in robots.txt on production", () => {
    const rules = robots().rules;
    const groups = Array.isArray(rules) ? rules : [rules];
    const bots = groups.find((g) => Array.isArray(g.userAgent) && g.userAgent.includes("Twitterbot"));
    expect(bots?.disallow).toEqual(PREVIEW_DISALLOW);
    expect(groups.find((g) => g.userAgent === "*")?.disallow).toEqual(CRAWL_DISALLOW);
  });
});
