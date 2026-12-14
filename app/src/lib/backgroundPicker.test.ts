import { describe, it, expect } from "vitest";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { BACKGROUND_GROUPS, BUILT_IN_BACKGROUNDS } from "./background";

describe("built-in background picker", () => {
  it("has a file for every listed background", () => {
    for (const b of BUILT_IN_BACKGROUNDS) {
      expect(existsSync(join(process.cwd(), "public/backgrounds", `${b.id}.jpg`)), b.id).toBe(true);
    }
  });

  it("lists each background once, in named groups", () => {
    const ids = BUILT_IN_BACKGROUNDS.map((b) => b.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(BACKGROUND_GROUPS.every((g) => g.label && g.items.length > 0)).toBe(true);
  });

  it("starts with the satin waves", () => {
    expect(BACKGROUND_GROUPS[0].label).toBe("Satin waves");
  });
});
