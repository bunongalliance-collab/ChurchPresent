// Runs SteadySound on the microphone's pieces, away from the page (see steadySound.ts)
import { SteadySound } from "./steadySound";

const stop = new AbortController();

onmessage = (e: MessageEvent<"stop" | { from: ReadableStream<AudioData>; to: WritableStream<AudioData> }>) => {
  if (e.data === "stop") { stop.abort(); return; }   // lets go of the microphone track
  let steady: SteadySound | null = null, rate = 0, given = 0;
  const work = new TransformStream<AudioData, AudioData>({
    transform(piece, out) {
      if (!steady || piece.sampleRate !== rate) { rate = piece.sampleRate; steady = new SteadySound(rate); }
      const chans = Array.from({ length: piece.numberOfChannels }, (_, planeIndex) => {
        const c = new Float32Array(piece.numberOfFrames);
        piece.copyTo(c, { planeIndex, format: "f32-planar" });
        return c;
      });
      const time = piece.timestamp / 1e6;
      piece.close();
      for (const p of steady.push(time, chans)) {
        const n = p.chans[0].length, data = new Float32Array(n * p.chans.length);
        p.chans.forEach((c, i) => data.set(c, i * n));
        out.enqueue(new AudioData({ format: "f32-planar", sampleRate: rate, numberOfFrames: n, numberOfChannels: p.chans.length, timestamp: Math.round(p.time * 1e6), data }));
        if (++given === 40) postMessage("sound");   // 0.4 seconds: past the first rush of waiting pieces
      }
    },
  });
  e.data.from.pipeThrough(work, { signal: stop.signal }).pipeTo(e.data.to).catch(() => undefined);   // ends when the recording stops
};
postMessage("ready");
