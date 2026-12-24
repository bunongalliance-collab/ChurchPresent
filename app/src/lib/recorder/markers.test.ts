import { describe, it, expect } from "vitest";
import { captionMarker, manualMarker, markersJson } from "./markers";

describe("captionMarker", () => {
  it("makes a marker when the lower third text appears", () => {
    expect(captionMarker(null, { title: "Pastor", subtitle: "Sunday" }, 12.34)).toEqual({ sec: 12.3, kind: "caption", title: "Pastor", subtitle: "Sunday" });
  });

  it("makes a marker when it changes", () => {
    expect(captionMarker({ title: "A", subtitle: "" }, { title: "B", subtitle: "" }, 5)?.title).toBe("B");
  });

  it("makes a marker when it is cleared", () => {
    expect(captionMarker({ title: "A", subtitle: "x" }, null, 7)).toEqual({ sec: 7, kind: "caption", title: "", subtitle: "" });
  });

  it("makes nothing when the text is the same", () => {
    expect(captionMarker({ title: "A", subtitle: "x" }, { title: "A", subtitle: "x" }, 9)).toBeNull();
    expect(captionMarker(null, null, 9)).toBeNull();
  });
});

describe("manualMarker", () => {
  it("records the time and what is on screen", () => {
    expect(manualMarker(61.04, { title: "Hymn", subtitle: "Verse 1" })).toEqual({ sec: 61, kind: "manual", title: "Hymn", subtitle: "Verse 1" });
  });

  it("works with nothing on screen", () => {
    expect(manualMarker(3, null)).toEqual({ sec: 3, kind: "manual", title: "", subtitle: "" });
  });
});

describe("markersJson", () => {
  it("writes the file name, the start time and the markers in time order", () => {
    const json = JSON.parse(markersJson("John 3-16 - Pastor - 2026-12-24.mp4", new Date("2026-12-24T09:00:00Z"), [
      { sec: 30, kind: "manual", title: "B", subtitle: "" },
      { sec: 10, kind: "caption", title: "A", subtitle: "" },
    ]));
    expect(json.file).toBe("John 3-16 - Pastor - 2026-12-24.mp4");
    expect(json.startedAt).toBe("2026-12-24T09:00:00.000Z");
    expect(json.markers.map((m: { sec: number }) => m.sec)).toEqual([10, 30]);
  });
});
