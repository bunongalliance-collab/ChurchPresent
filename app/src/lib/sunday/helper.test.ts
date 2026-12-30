import { describe, expect, it } from "vitest";
import { nextOpening } from "./helper";
const tue = new Date(2026, 11, 29, 23, 19);
describe("when the page opens next", () => {
  it("names the day, so a forgotten day is seen", () => {
    expect(nextOpening({ on: true, time: "23:20", days: [0] }, tue)).toBe("Sunday, January 3 at 11:20 PM");
    expect(nextOpening({ on: true, time: "23:20", days: [0, 2] }, tue)).toBe("today at 11:20 PM");
    expect(nextOpening({ on: true, time: "07:30", days: [3] }, tue)).toBe("tomorrow at 7:30 AM");
  });
  it("a time already past today is next week", () => {
    expect(nextOpening({ on: true, time: "23:19", days: [2] }, tue)).toBe("Tuesday, January 5 at 11:19 PM");
  });
  it("an older helper opens on Sundays", () => {
    expect(nextOpening({ on: true, time: "07:30" }, tue)).toContain("Sunday");
  });
});
