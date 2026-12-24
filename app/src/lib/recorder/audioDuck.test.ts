import { describe, it, expect } from "vitest";
import { makeDuck, DUCK_LEVEL, type AudioLike } from "./audioDuck";

// A fake audio context that records the gain changes and the connections
function fakeCtx(state = "running") {
  const log: { gains: number[]; connects: string[]; closed: boolean } = { gains: [], connects: [], closed: false };
  const ctx: AudioLike & { resumed: boolean } = {
    state,
    currentTime: 0,
    resumed: false,
    resume: async () => { ctx.resumed = true; },
    close: async () => { log.closed = true; },
    createMediaStreamSource: () => ({ connect: (n) => { log.connects.push(`source->${(n as { name: string }).name}`); return n; } }),
    createGain: () => ({
      name: "gain",
      gain: { setTargetAtTime: (v: number) => { log.gains.push(v); } },
      connect: (n: unknown) => { log.connects.push(`gain->${(n as { name: string }).name}`); return n; },
    }) as unknown as ReturnType<AudioLike["createGain"]>,
    createMediaStreamDestination: () => ({ name: "dest", stream: { getAudioTracks: () => [{ kind: "audio" }] } as unknown as MediaStream }) as unknown as { stream: MediaStream },
  };
  return { ctx, log };
}

const src = {} as MediaStream;

describe("makeDuck", () => {
  it("routes the microphone source through a gain into the destination", () => {
    const { ctx, log } = fakeCtx();
    const d = makeDuck(src, () => ctx);
    expect(d).not.toBeNull();
    expect(log.connects).toEqual(["source->gain", "gain->dest"]);
  });

  it("starts at full level and ducks to the set level during the intro", () => {
    const { ctx, log } = fakeCtx();
    const d = makeDuck(src, () => ctx)!;
    expect(log.gains[0]).toBe(1);
    d.setDucked(true);
    expect(log.gains[log.gains.length - 1]).toBe(DUCK_LEVEL);
    d.setDucked(false);
    expect(log.gains[log.gains.length - 1]).toBe(1);
  });

  it("gives the recording a track from the destination", () => {
    const { ctx } = fakeCtx();
    const d = makeDuck(src, () => ctx)!;
    expect(d.tracks).toHaveLength(1);
  });

  it("resumes a suspended context and closes it when done", () => {
    const { ctx, log } = fakeCtx("suspended");
    const d = makeDuck(src, () => ctx)!;
    expect(ctx.resumed).toBe(true);
    d.close();
    expect(log.closed).toBe(true);
  });

  it("returns null when there is no audio context", () => {
    expect(makeDuck(src, () => null)).toBeNull();
  });

  it("keeps the level low, never silent", () => {
    expect(DUCK_LEVEL).toBeGreaterThan(0);
    expect(DUCK_LEVEL).toBeLessThan(0.5);
  });
});
