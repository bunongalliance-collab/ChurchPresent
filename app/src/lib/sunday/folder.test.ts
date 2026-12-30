import { describe, expect, it } from "vitest";
import { askWrite, newFile, type Folder } from "./folder";
const folder = (names: string[], perm = "granted", asked = "granted") => {
  const made: string[] = [];
  const f = { name: "Sunday", queryPermission: async () => perm, requestPermission: async () => asked,
    getFileHandle: async (n: string, o?: { create: boolean }) => { if (!o?.create && !names.includes(n)) throw new DOMException("", "NotFoundError"); if (o?.create) made.push(n); return { name: n }; } } as unknown as Folder;
  return { f, made };
};
describe("the recordings folder", () => {
  it("never writes over a recording that is there", async () => {
    const { f, made } = folder(["John 3 16.mp4", "John 3 16 (2).mp4"]);
    await newFile(f, "John 3 16.mp4");
    expect(made).toEqual(["John 3 16 (3).mp4"]);
  });
  it("asks Chrome only when the permission is not there", async () => {
    expect(await askWrite(folder([], "prompt", "granted").f)).toBe(true);
    expect(await askWrite(folder([], "prompt", "denied").f)).toBe(false);
    expect(await askWrite(null)).toBe(false);
  });
});
