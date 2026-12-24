import { describe, it, expect, vi, afterEach } from "vitest";
import { openSink } from "./media";

// Browser pieces the sink uses, stubbed for Node
function stubBrowser(opts: { storage: boolean }) {
  const downloads: Blob[] = [];
  const written: Blob[] = [];
  const removed: string[] = [];
  let file: Blob | null = null;
  const dir = {
    async getFileHandle(name: string) {
      return {
        async createWritable() {
          return {
            async write(b: Blob) { written.push(b); },
            async close() { file = new Blob(written); },
          };
        },
        async getFile() { return file!; },
        name,
      };
    },
    async removeEntry(name: string) { removed.push(name); },
  };
  vi.stubGlobal("window", {});
  vi.stubGlobal("navigator", opts.storage ? { storage: { getDirectory: async () => dir } } : {});
  let lastUrlBlob: Blob | null = null;
  vi.stubGlobal("document", {
    body: { appendChild: () => undefined },
    createElement: () => ({ click: () => { downloads.push(lastUrlBlob!); }, remove: () => undefined }),
  });
  vi.stubGlobal("URL", { createObjectURL: (b: Blob) => { lastUrlBlob = b; return "blob:x"; }, revokeObjectURL: () => undefined });
  return { downloads, written, removed };
}

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("openSink without a save dialog", () => {
  it("writes the pieces to private storage and downloads that file, not a copy in memory", async () => {
    vi.useFakeTimers();
    const b = stubBrowser({ storage: true });
    const sink = (await openSink("Service.mp4", "video/mp4", "mp4"))!;
    expect(sink.direct).toBe(false);
    await sink.write(new Blob(["aaaa"]));
    await sink.write(new Blob(["bb"]));
    // Nothing is held in memory: each piece went straight to the file
    expect(b.written.length).toBe(2);
    await sink.close();
    expect(b.downloads.length).toBe(1);
    expect(await b.downloads[0].text()).toBe("aaaabb");
    // The temporary copy is removed after the download has started
    expect(b.removed.length).toBe(0);
    vi.advanceTimersByTime(121_000);
    expect(b.removed.length).toBe(1);
  });

  it("falls back to keeping the pieces in memory when private storage is missing", async () => {
    const b = stubBrowser({ storage: false });
    const sink = (await openSink("Service.webm", "video/webm", "webm"))!;
    await sink.write(new Blob(["12"]));
    await sink.write(new Blob(["34"]));
    await sink.close();
    expect(b.downloads.length).toBe(1);
    expect(await b.downloads[0].text()).toBe("1234");
  });
});
