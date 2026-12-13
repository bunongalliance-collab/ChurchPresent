import { describe, it, expect } from "vitest";
import { cleanTitle, titledFileName } from "./title";

describe("sermon title", () => {
  it("removes characters a file name cannot hold and tidies spaces", () => {
    expect(cleanTitle('  Faith: in/the "storm"?  ')).toBe("Faith in the storm");
  });

  it("caps very long titles", () => {
    expect(cleanTitle("a".repeat(200)).length).toBe(80);
  });

  it("leaves the file name alone when there is no title", () => {
    expect(titledFileName("Service 2026-12-13 11-00.webm", "   ")).toBe("Service 2026-12-13 11-00.webm");
  });

  it("puts the title in front of the file name", () => {
    expect(titledFileName("Service 2026-12-13 11-00.webm", "Faith")).toBe("Faith - Service 2026-12-13 11-00.webm");
  });
});
