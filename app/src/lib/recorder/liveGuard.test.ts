import { describe, it, expect, vi, afterEach } from "vitest";
import { cancelLeave, confirmLeave, getPendingLeave, isLiveGuarded, requestLeave, setLiveGuard, subscribeLeave } from "./liveGuard";

afterEach(() => {
  setLiveGuard(null);
  cancelLeave();
});

describe("live guard", () => {
  it("lets the move through when nothing is streaming", () => {
    expect(isLiveGuarded()).toBe(false);
    expect(requestLeave("#program")).toBe(false);
    expect(getPendingLeave()).toBeNull();
  });

  it("holds the move while streaming and remembers the page", () => {
    setLiveGuard(() => {});
    expect(requestLeave("#program")).toBe(true);
    expect(getPendingLeave()).toBe("#program");
  });

  it("stay: closes the question and keeps the stream and the guard", () => {
    const stop = vi.fn();
    setLiveGuard(stop);
    requestLeave("#program");
    cancelLeave();
    expect(getPendingLeave()).toBeNull();
    expect(stop).not.toHaveBeenCalled();
    expect(isLiveGuarded()).toBe(true);
  });

  it("stop and leave: stops the stream, clears the guard and returns the page", () => {
    const stop = vi.fn();
    setLiveGuard(stop);
    requestLeave("#builder");
    expect(confirmLeave()).toBe("#builder");
    expect(stop).toHaveBeenCalledTimes(1);
    expect(isLiveGuarded()).toBe(false);
    expect(getPendingLeave()).toBeNull();
  });

  it("tells listeners when a question opens and closes", () => {
    const seen = vi.fn();
    const off = subscribeLeave(seen);
    setLiveGuard(() => {});
    requestLeave("#notes");
    cancelLeave();
    off();
    expect(seen).toHaveBeenCalledTimes(2);
  });

  it("clears an open question when the stream ends on its own", () => {
    setLiveGuard(() => {});
    requestLeave("#notes");
    setLiveGuard(null);
    expect(getPendingLeave()).toBeNull();
  });
});
