import { describe, it, expect } from "vitest";
import { cleanTitle, titledFileName, titleFromFile } from "./title";
import { fileName } from "./media";
import { introFileBase } from "./intro";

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

describe("a recording's own name", () => {
  const first = new Date(2026, 11, 27, 9, 5, 7), second = new Date(2026, 11, 27, 9, 5, 41);
  const verse = { reference: "John 3:16", text: "" };

  it("ends with the start time to the second", () => {
    expect(fileName("mp4", first)).toBe("Service 2026-12-27 09-05-07.mp4");
    expect(introFileBase(verse, "Pastor Lee", first)).toBe("John 3-16 - Pastor Lee - 2026-12-27 09-05-07");
    expect(introFileBase(verse, "", first)).toBe("John 3-16 - 2026-12-27 09-05-07");
  });

  it("differs for a restart in the same minute", () => {
    expect(fileName("mp4", second)).not.toBe(fileName("mp4", first));
    expect(introFileBase(verse, "Pastor Lee", second)).not.toBe(introFileBase(verse, "Pastor Lee", first));
  });

  it("does not put the time in the title of a post", () => {
    expect(titleFromFile("John 3-16 - Pastor Lee - 2026-12-27 09-05-07.mp4")).toBe("John 3-16 - Pastor Lee - 2026-12-27");
    expect(titleFromFile("Faith - Service 2026-12-27 09-05-07 (1).webm")).toBe("Faith - Service 2026-12-27");
    expect(titleFromFile("Faith - Service 2026-12-13 11-00.webm")).toBe("Faith - Service 2026-12-13");
    expect(titleFromFile("John 3-16 - Pastor.mp4")).toBe("John 3-16 - Pastor");
  });
});
