import { describe, expect, it } from "vitest";
import { DEFAULT_SCRIM, MAX_SCRIM, clampScrim, safePhotoUrl, slideBackground } from "./background";

const PHOTO = "https://example.supabase.co/storage/v1/object/public/lyric-backgrounds/abc/1.jpg";

describe("slideBackground", () => {
  it("is the colour alone when there is no photo (existing decks look the same)", () => {
    expect(slideBackground("#213648")).toBe("#213648");
    expect(slideBackground("#213648", null, 0.5)).toBe("#213648");
    expect(slideBackground("#213648", "")).toBe("#213648");
  });

  it("puts the photo under a dark layer at the chosen strength, with the colour underneath", () => {
    const css = slideBackground("#3A302C", PHOTO, 0.55);
    expect(css).toContain("rgba(0, 0, 0, 0.55)");
    expect(css).toContain(`url("${PHOTO}") center / cover no-repeat`);
    expect(css.endsWith(", #3A302C")).toBe(true);
    // The dark layer is the first (top) layer, the photo second, the colour last
    expect(css.indexOf("linear-gradient")).toBeLessThan(css.indexOf("url("));
  });

  it("uses the default strength when none is given", () => {
    expect(slideBackground("#000", PHOTO)).toContain(`rgba(0, 0, 0, ${DEFAULT_SCRIM})`);
  });
});

describe("clampScrim", () => {
  it("keeps the dark layer between 0 and the maximum", () => {
    expect(clampScrim(-1)).toBe(0);
    expect(clampScrim(2)).toBe(MAX_SCRIM);
    expect(clampScrim(0.3)).toBe(0.3);
    expect(clampScrim(undefined)).toBe(DEFAULT_SCRIM);
    expect(clampScrim(NaN)).toBe(DEFAULT_SCRIM);
  });
});

describe("safePhotoUrl", () => {
  it("accepts an https address", () => {
    expect(safePhotoUrl(PHOTO)).toBe(PHOTO);
  });

  it("accepts the built-in backgrounds shipped with the app", () => {
    expect(safePhotoUrl("/backgrounds/dawn.jpg")).toBe("/backgrounds/dawn.jpg");
    expect(safePhotoUrl("/backgrounds/night.jpg")).toBe("/backgrounds/night.jpg");
  });

  it("refuses anything else that is not a web address or a built-in background", () => {
    expect(safePhotoUrl("/backgrounds/other.jpg")).toBeNull();
    expect(safePhotoUrl("/etc/passwd")).toBeNull();
  });

  it("refuses anything that could break out of the CSS or is not https", () => {
    expect(safePhotoUrl("http://example.com/a.jpg")).toBeNull();
    expect(safePhotoUrl('https://x.com/a.jpg");background:red')).toBeNull();
    expect(safePhotoUrl("https://x.com/a (1).jpg")).toBeNull();
    expect(safePhotoUrl("javascript:alert(1)")).toBeNull();
  });
});
