import { expect, it } from "vitest";
import { driveWarning } from "./drive";

it("says nothing with room for a service, or when the helper does not say", () => {
  expect(driveWarning({ name: "C", free: 22e9 }, 11, false)).toBe("");
  expect(driveWarning(undefined, 11, false)).toBe("");
});
it("says how much video fits before recording", () => {
  expect(driveWarning({ name: "C", free: 11e9 }, 11, false)).toContain("Drive C has 11 GB free, room for about 1 h 0 min");
  expect(driveWarning({ name: "", free: 1e9 }, 11, false)).toContain("This computer's drive has 1.0 GB free, room for about 5 minutes");
});
it("while recording, speaks up only when the drive is almost full", () => {
  expect(driveWarning({ name: "C", free: 11e9 }, 11, true)).toBe("");
  expect(driveWarning({ name: "C", free: 2e9 }, 11, true)).toContain("press Stop now");
});
