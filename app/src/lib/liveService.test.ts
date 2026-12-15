import { describe, expect, it } from "vitest";
import { liveChannel, parseLocalService } from "./liveService";

describe("live service", () => {
  it("names the church's live channel", () => {
    expect(liveChannel("abc-123")).toBe("church-live-abc-123");
  });

  it("reads a saved service", () => {
    const raw = JSON.stringify({ churchId: "c1", title: "Sunday Service", serviceDate: "2026-12-13", startedAt: 5 });
    expect(parseLocalService(raw)).toEqual({ churchId: "c1", title: "Sunday Service", serviceDate: "2026-12-13", startedAt: 5 });
  });

  it("treats missing, damaged or church-less saves as no service", () => {
    expect(parseLocalService(null)).toBeNull();
    expect(parseLocalService("not json")).toBeNull();
    expect(parseLocalService("null")).toBeNull();
    expect(parseLocalService(JSON.stringify({ title: "x" }))).toBeNull();
    expect(parseLocalService(JSON.stringify({ churchId: "" }))).toBeNull();
  });

  it("fills in missing title, date and start time", () => {
    expect(parseLocalService(JSON.stringify({ churchId: "c1" }))).toEqual({ churchId: "c1", title: "", serviceDate: "", startedAt: 0 });
  });
});
