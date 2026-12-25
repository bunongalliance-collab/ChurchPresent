import { describe, expect, it } from "vitest";
import { itemLabel, hasBunong } from "./orderLines";

describe("itemLabel", () => {
  it("returns the English name by default", () => {
    expect(itemLabel("Opening Song", "en")).toBe("Opening Song");
  });
  it("returns the Bunong name when lang is bn", () => {
    expect(itemLabel("Reading", "bn")).toBe("Trong Răk");
  });
  it("falls back to English when there is no Bunong name", () => {
    expect(itemLabel("Response & Prayer", "bn")).toBe("Response & Prayer");
  });
  it("treats a custom item as English", () => {
    expect(itemLabel("Team Story", "bn")).toBe("Team Story");
    expect(hasBunong("Team Story")).toBe(false);
  });
});
