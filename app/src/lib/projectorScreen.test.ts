import { describe, expect, it } from "vitest";
import { pickProjector, screenKey, type Scr } from "./projectorScreen";
const s = (label: string, availLeft: number, isPrimary = false): Scr => ({ label, availLeft, availTop: 0, availWidth: 1920, availHeight: 1080, isPrimary });
const main = s("Laptop", 0, true), hdmi = s("HDMI", 1920), tv = s("TV", 3840);
describe("which monitor is the projector", () => {
  it("is the only other one, and none when there is one monitor", () => {
    expect(pickProjector([main, hdmi])).toBe(hdmi);
    expect(pickProjector([main])).toBe("none");
    expect(pickProjector([main], screenKey(main))).toBe("none");
  });
  it("is asked for with several, and the choice is kept", () => {
    expect(pickProjector([main, hdmi, tv])).toBe("choose");
    expect(pickProjector([main, hdmi, tv], screenKey(tv))).toBe(tv);
  });
  it("is found again at another position, and can be the main monitor", () => {
    expect(pickProjector([main, hdmi, { ...tv, availLeft: -1920 }], screenKey(tv))).toMatchObject({ label: "TV" });
    expect(pickProjector([main, hdmi], screenKey(main))).toBe(main);
  });
  it("two monitors with the same name need the exact one", () => {
    expect(pickProjector([main, s("X", 1), s("X", 2)], "X@9,0")).toBe("choose");
  });
});
