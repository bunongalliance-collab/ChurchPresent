import { describe, expect, it } from "vitest";
import { percent, postStatus, timeLeft, type Post } from "./posts";

const post = (over: Partial<Post>): Post => ({ id: "a", title: "John 3:16", page: "Test Page", state: "waiting", note: "", done: 0, total: 0, canCancel: true, canRetry: false, ...over });

describe("posting status", () => {
  it("shows the step, the percentage, the amount and the time left", () => {
    expect(postStatus(post({ state: "preparing", done: 30, total: 120 }), null)).toBe("Step 1 of 3: Getting the video ready, 25%");
    expect(postStatus(post({ state: "uploading", done: 1.2e9, total: 4e9 }), 25 * 60_000)).toBe("Step 2 of 3: Uploading, 30% (1.2 GB of 4.0 GB), about 25 min left");
    expect(postStatus(post({ state: "posted" }), null)).toBe("Posted to Test Page");
  });
  it("says why it waits", () => {
    expect(postStatus(post({ note: "offline" }), null)).toMatch(/internet/);
    expect(postStatus(post({ note: "recording" }), null)).toMatch(/recording stops/);
    expect(postStatus(post({}), null)).toBe("Waiting its turn.");
  });
  it("never divides by nothing or passes 100%", () => {
    expect(percent({ done: 5, total: 0 })).toBe(0);
    expect(percent({ done: 9, total: 8 })).toBe(100);
    expect(timeLeft(20_000)).toBe("less than a minute left");
    expect(timeLeft(125 * 60_000)).toBe("about 2 h 5 min left");
  });
});
