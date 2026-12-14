import { describe, expect, it } from "vitest";
import { codeParts } from "@/lib/utils";

describe("codeParts", () => {
  it("splits inline code at its spaces only", () => {
    expect(codeParts("--for 6h")).toEqual(["--for", " ", "6h"]);
    expect(codeParts('sleepytoken pin "continue <folder>"')).toEqual([
      "sleepytoken",
      " ",
      "pin",
      " ",
      '"continue',
      " ",
      '<folder>"',
    ]);
    expect(codeParts("a  b")).toEqual(["a", "  ", "b"]);
  });

  it("leaves one-word code and code blocks alone", () => {
    expect(codeParts("--dry-run")).toBeNull();
    expect(codeParts(" padded ")).toBeNull();
    expect(codeParts("line one\nline two")).toBeNull();
  });
});
