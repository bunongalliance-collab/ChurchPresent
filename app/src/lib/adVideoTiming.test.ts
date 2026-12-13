import { describe, expect, it } from "vitest";
import {
  AD_BLACK_FROM, AD_FPS, AD_HOLD_BY, AD_OUT_START, AD_SECONDS, AD_STYLES,
  animsById, blackAt, buildEntry, buildOut, pickBatchStyles, poseAt, poseFor, REST, outPoseAt,
} from "./adVideoTiming";

// Every combination the thumbnail can produce: 1 to 5 title lines, with or without each optional part
const titles = (n: number) => Array.from({ length: n }, (_, i) => `t${i}`);
const CASES: string[][] = [1, 2, 3, 4, 5].flatMap((n) => [
  ["church", ...titles(n), "photo", "verse", "ref", "date", "pastor"],
  [...titles(n), "verse", "ref"],
  [...titles(n), "photo", "pastor"],
  ["church", ...titles(n)],
]);

describe("video timing", () => {
  it("is 12 seconds at 30 fps", () => {
    expect(AD_SECONDS).toBe(12);
    expect(AD_FPS).toBe(30);
  });

  it.each(AD_STYLES)("%s: everything arrives by 4.2 s and holds until the out starts at 8.6 s", (style) => {
    for (const ids of CASES) {
      const entry = buildEntry(style, ids);
      expect(entry.map((a) => a.id)).toEqual(ids);
      for (const a of entry) {
        expect(a.start + a.dur, `${style} ${a.id}`).toBeLessThanOrEqual(AD_HOLD_BY + 1e-9);
        for (const t of [AD_HOLD_BY + 0.01, 6, AD_OUT_START - 0.01]) {
          expect(poseAt(a, t), `${style} ${a.id} at ${t}`).toEqual(REST);
        }
      }
    }
  });

  it.each(AD_STYLES)("%s: everything leaves from 8.6 s, in reverse order, and is gone by 11.4 s", (style) => {
    for (const ids of CASES) {
      const entry = buildEntry(style, ids);
      const out = buildOut(entry);
      expect(out.map((a) => a.id)).toEqual([...ids].reverse());
      for (const a of out) {
        expect(a.start, `${style} ${a.id}`).toBeGreaterThanOrEqual(AD_OUT_START - 1e-9);
        expect(a.start + a.dur, `${style} ${a.id}`).toBeLessThanOrEqual(11.4 + 1e-9);
        expect(outPoseAt(a, 11.5), `${style} ${a.id} after leaving`).toEqual(expect.objectContaining({ alpha: 0 }));
      }
    }
  });

  it("every style ends on the same frame: all elements gone, then black", () => {
    const ids = ["church", "t0", "t1", "photo", "verse", "ref", "date", "pastor"];
    for (const style of AD_STYLES) {
      const map = animsById(style, ids);
      for (const id of ids) {
        const pose = poseFor(map.get(id), map.get(`out:${id}`), AD_SECONDS);
        expect(pose.alpha, `${style} ${id} at the end`).toBe(0);
      }
      expect(blackAt(AD_SECONDS)).toBe(1);
    }
  });

  it("black fade: none before 10.4 s, full at 12 s", () => {
    expect(blackAt(AD_BLACK_FROM)).toBe(0);
    expect(blackAt(9)).toBe(0);
    expect(blackAt(11)).toBeGreaterThan(0);
    expect(blackAt(11)).toBeLessThan(1);
    expect(blackAt(AD_SECONDS)).toBe(1);
  });

  it("every style moves the same elements, so every style ends on the same frame", () => {
    const ids = ["church", "t0", "t1", "photo", "verse", "ref", "date", "pastor"];
    for (const style of AD_STYLES) {
      expect(buildEntry(style, ids).map((a) => a.id).sort()).toEqual([...ids].sort());
    }
  });

  it("slide: church from above, title from below, verse from right, ref from left, photo from right", () => {
    const ids = ["church", "t0", "photo", "verse", "ref", "date", "pastor"];
    const entry = buildEntry("slide", ids);
    const by = Object.fromEntries(entry.map((a) => [a.id, a]));
    expect([by.church.dx, by.church.dy]).toEqual([0, -120]);
    expect(by.t0.dy).toBe(120);
    expect(by.verse.dx).toBe(120);
    expect(by.ref.dx).toBe(-120);
    expect(by.photo.dx).toBe(120);
    expect(by.date.dy).toBe(120);
    expect(by.church.dur).toBe(0.6);
    const starts = entry.map((a) => a.start);
    expect(starts[0]).toBe(0);
    expect(starts[starts.length - 1]).toBeCloseTo(3.2, 9);
  });

  it("rise: 80 px from below, 0.9 s each", () => {
    for (const a of buildEntry("rise", ["church", "t0", "photo", "verse"])) {
      expect(a.dur).toBe(0.9);
      expect(a.dy).toBe(80);
    }
  });

  it("cascade: title lines 0.28 s apart from above with a bounce; the rest from the right", () => {
    const entry = buildEntry("cascade", ["church", "t0", "t1", "t2", "photo", "verse", "ref"]);
    const t = entry.filter((a) => a.group === "title");
    expect(t[1].start - t[0].start).toBeCloseTo(0.28, 9);
    expect(t.every((a) => a.dy === -90 && a.dur === 0.8)).toBe(true);
    expect(entry.filter((a) => ["photo", "verse", "ref"].includes(a.id)).every((a) => a.dx === 120)).toBe(true);
  });

  it("wipe: nothing moves, everything only reveals, and leaves by closing the reveal", () => {
    const ids = ["church", "t0", "t1", "photo", "verse", "pastor"];
    for (const a of buildEntry("wipe", ids)) {
      expect(a.dx).toBe(0);
      expect(a.dy).toBe(0);
      expect(a.wipe).toBe(true);
    }
    for (const a of buildOut(buildEntry("wipe", ids))) {
      expect(a.wipe).toBe(true);
      expect(outPoseAt(a, a.start + a.dur / 2).reveal).toBeLessThan(1);
    }
  });

  it("wipe: title lines 0.18 s apart, 0.55 s each", () => {
    const t = buildEntry("wipe", ["church", "t0", "t1", "t2"]).filter((a) => a.group === "title");
    expect(t[1].start - t[0].start).toBeCloseTo(0.18, 9);
    expect(t.every((a) => a.dur === 0.55)).toBe(true);
  });

  it("snap: title lines from the left 0.12 s apart; photo and pastor pop; done by about 3 s", () => {
    const ids = ["church", "t0", "t1", "t2", "photo", "verse", "ref", "date", "pastor"];
    const entry = buildEntry("snap", ids);
    const t = entry.filter((a) => a.group === "title");
    expect(t[1].start - t[0].start).toBeCloseTo(0.12, 9);
    expect(t.every((a) => a.dx === -80)).toBe(true);
    expect(entry.find((a) => a.id === "photo")!.pop).toBe(true);
    expect(Math.max(...entry.map((a) => a.start + a.dur))).toBeLessThanOrEqual(3);
  });

  it("drift: 1.1 s fades, 70 px from the left, title lines 0.35 s apart", () => {
    const entry = buildEntry("drift", ["church", "t0", "t1", "photo", "verse"]);
    const t = entry.filter((a) => a.group === "title");
    expect(t[1].start - t[0].start).toBeCloseTo(0.35, 9);
    expect(entry.every((a) => a.dur === 1.1)).toBe(true);
    expect(entry.filter((a) => a.id !== "church" && !a.id.startsWith("t")).every((a) => a.dx === -70)).toBe(true);
  });

  it("compresses a long text so it still holds by 4.2 s, keeping the order", () => {
    const ids = ["church", ...titles(5), "photo", "verse", "ref", "date", "pastor"];
    for (const style of AD_STYLES) {
      const entry = buildEntry(style, ids);
      expect(entry.map((a) => a.id)).toEqual(ids);
      expect(Math.max(...entry.map((a) => a.start + a.dur))).toBeLessThanOrEqual(AD_HOLD_BY + 1e-9);
    }
  });

  it("opacity rises a bit faster than the movement", () => {
    const a = buildEntry("rise", ["church", "t0"]).find((x) => x.id === "t0")!;
    const mid = poseAt(a, a.start + a.dur / 2);
    const moved = 1 - mid.dy / a.dy;
    expect(mid.alpha).toBeGreaterThan(moved);
  });

  it("picks one different style per video, at random, up to six", () => {
    let seed = 7;
    const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const six = pickBatchStyles(6, rand);
    expect([...six].sort()).toEqual([...AD_STYLES].sort());
    expect(new Set(pickBatchStyles(3, rand)).size).toBe(3);
    expect(pickBatchStyles(9)).toHaveLength(6);
    expect(pickBatchStyles(0)).toHaveLength(1);
  });
});
