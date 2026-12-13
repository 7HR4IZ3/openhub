import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";

// Modules on (nearly) every page. The dropdown library and the menus' own code
// load when a menu is first reached for (components/ui/deferred-menu.tsx); a
// static import here would put them back into every page's first load.
const EAGER = [
  "components/posts/post-card.tsx",
  "components/shell/account.tsx",
  "components/shell/nav.tsx",
  "components/posts/profile-view.tsx",
  "components/reader/code-viewer.tsx",
  "components/posts/source-card.tsx",
];

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

describe("first-load bundle guards", () => {
  test.each(EAGER)("%s does not import the dropdown menu or a deferred menu statically", (path) => {
    const src = read(path);
    expect(src).not.toMatch(/from "@radix-ui\/react-dropdown-menu"/);
    expect(src).not.toMatch(/from "\.\/(post-menu|repost-menu|account-menu)"/);
    expect(src).not.toMatch(/from "@\/components\/people\/profile-menu"/);
    expect(src).not.toMatch(/from "@\/components\/posts\/share-items"/);
  });

  test("the deferred menus are loaded with lazy()", () => {
    expect(read("components/posts/post-card.tsx")).toMatch(/lazy\(\(\) => import\("\.\/post-menu"\)\)/);
    expect(read("components/posts/post-card.tsx")).toMatch(/lazy\(\(\) => import\("\.\/repost-menu"\)\)/);
    expect(read("components/shell/account.tsx")).toMatch(/lazy\(\(\) => import\("\.\/account-menu"\)\)/);
    expect(read("components/posts/profile-view.tsx")).toMatch(/import\("@\/components\/people\/profile-menu"\)/);
  });

  test("only the Latin subsets of Geist are loaded, and Newsreader's italic isn't preloaded", () => {
    const layout = read("app/layout.tsx");
    expect(layout).not.toMatch(/from "geist\/font/);
    expect(layout).toMatch(/style: "italic",[\s\S]*?preload: false/);
  });
});
