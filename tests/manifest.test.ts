import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import manifest from "@/app/manifest";

describe("web app manifest", () => {
  test("installs as a standalone app with icons that exist", () => {
    const m = manifest();
    expect(m.display).toBe("standalone");
    expect(m.start_url).toBe("/");
    const icons = m.icons ?? [];
    expect(icons.some((i) => i.purpose === "maskable")).toBe(true);
    expect(icons.some((i) => i.sizes === "512x512" && i.purpose === "any")).toBe(true);
    for (const icon of icons) expect(existsSync(join(process.cwd(), "public", icon.src))).toBe(true);
    expect(existsSync(join(process.cwd(), "app", "apple-icon.png"))).toBe(true);
  });

  test("shortcuts point at app routes", () => {
    expect((manifest().shortcuts ?? []).map((s) => s.url)).toEqual(["/compose", "/explore", "/notifications"]);
  });
});
