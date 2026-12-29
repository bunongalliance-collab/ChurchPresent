import { describe, expect, it } from "vitest";
import { fit, SteadySound } from "./steadySound";

const RATE = 48000, STEP = 480;
// A sound card that gives `real` samples a second while it says 48000. Returns seconds of sound recorded and of time passed.
function run(seconds: number, real: number, lost: (k: number) => boolean = () => false, jitter = 0) {
  const s = new SteadySound(RATE);
  let out = 0, worst = 0, seam = 0;
  const pieces = Math.floor((seconds * real) / STEP);
  for (let k = 0; k < pieces; k++) {
    if (lost(k)) continue;
    const time = 100 + (k * STEP) / real;
    const late = jitter ? ((k * 7919) % 100) / 100 * jitter : 0;
    for (const p of s.push(time + late, [new Float32Array(STEP).fill(0.5), new Float32Array(STEP).fill(0.5)])) {
      seam = Math.max(seam, Math.abs(p.time - 100 - out / RATE), Math.abs(p.chans[0].length - p.chans[1].length), Math.abs(p.chans[0].length - STEP));
      out += p.chans[0].length;
    }
    worst = Math.max(worst, Math.abs(out / RATE - (time - 100 + STEP / real)));
  }
  expect(seam).toBeLessThan(1e-6);   // no hole and no overlap between pieces, and every piece the same length
  return { sound: out / RATE, time: (pieces * STEP) / real, worst };
}

describe("SteadySound", () => {
  it("changes nothing when the sound card keeps time", () => {
    const s = new SteadySound(RATE);
    for (let k = 0; k < 500; k++) {
      const c = [new Float32Array(STEP).fill(k)];
      expect(s.push(k * 0.01, c)).toEqual([{ time: expect.closeTo(k * 0.01, 6), chans: c }]);
    }
  });
  it("ten minutes with a slow or fast sound card stays within 20 ms", () => {
    for (const real of [47952, 48048]) {
      const r = run(600, real);
      expect(r.worst).toBeLessThan(0.02);
    }
  });
  it("lost pieces become silence, so later sound is not early", () => {
    const r = run(600, RATE, (k) => k % 1000 < 20 && k > 100);   // 200 ms lost every 10 seconds
    expect(Math.abs(r.sound - r.time)).toBeLessThan(0.05);
  });
  it("a few lost pieces, each too short to notice, do not add up", () => {
    const r = run(600, RATE, (k) => k % 300 === 5);
    expect(Math.abs(r.sound - r.time)).toBeLessThan(0.05);
  });
  it("late time stamps alone do not add silence", () => {
    const r = run(300, RATE, undefined, 0.03);
    expect(Math.abs(r.sound - r.time)).toBeLessThan(0.03);
  });
  it("too much sound is left out", () => {
    const s = new SteadySound(RATE);
    let out = 0;
    for (let k = 0; k < 1000; k++) for (const p of s.push(k < 100 ? k * 0.01 : k * 0.01 - 0.2, [new Float32Array(STEP)])) out += p.chans[0].length;
    expect(Math.abs(out / RATE - 9.8)).toBeLessThan(0.05);
  });
  it("a piece keeps its first and last sample when it is stretched", () => {
    const c = Float32Array.from({ length: 480 }, (_, i) => i);
    for (const n of [479, 481]) { const f = fit(c, n); expect([f.length, f[0], f[n - 1]]).toEqual([n, 0, 479]); }
  });
});
