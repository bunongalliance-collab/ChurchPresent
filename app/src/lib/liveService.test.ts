import { describe, expect, it } from "vitest";
import { liveChannel, refused, parseLocalService, programRefOf, sameService, serviceDateLabel } from "./liveService";

describe("which service", () => {
  it("matches on date and title, ignoring case and spacing", () => {
    expect(sameService({ title: "SUNDAY SERVICE", serviceDate: "2026-12-13" }, { title: "sunday  service ", serviceDate: "2026-12-13" })).toBe(true);
  });

  it("treats a different date as a different service, even with the same title", () => {
    expect(sameService({ title: "SUNDAY SERVICE", serviceDate: "2026-12-13" }, { title: "SUNDAY SERVICE", serviceDate: "2026-12-20" })).toBe(false);
  });

  it("reads the open program's cover label and date from its draft", () => {
    expect(programRefOf(JSON.stringify({ coverKind: "SUNDAY SERVICE", date: "2026-12-20", rows: [] }))).toEqual({ title: "SUNDAY SERVICE", serviceDate: "2026-12-20" });
    expect(programRefOf(null)).toBeNull();
    expect(programRefOf("not json")).toBeNull();
    expect(programRefOf(JSON.stringify({ coverKind: "X" }))).toBeNull();
  });
});

describe("live service", () => {
  it("names the church's live channel", () => {
    expect(liveChannel("abc-123")).toBe("church-live-abc-123");
  });

  it("shows the service date as a short label", () => {
    expect(serviceDateLabel("2026-12-13")).toBe("Sun 13 Dec");
    expect(serviceDateLabel("2026-12-20")).toBe("Sun 20 Dec");
  });

  it("gives no label for a missing or bad date", () => {
    expect(serviceDateLabel("")).toBe("");
    expect(serviceDateLabel("13/12/2026")).toBe("");
    expect(serviceDateLabel("2026-13-45")).toBe("");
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

describe("refused", () => {
  it("is true only when the database says no, not when the connection drops", () => {
    expect(refused('"Unauthorized: You do not have permissions to read from this Channel topic"')).toBe(true);
    expect(refused("transport failure")).toBe(false);
    expect(refused(undefined)).toBe(false);
  });
});
