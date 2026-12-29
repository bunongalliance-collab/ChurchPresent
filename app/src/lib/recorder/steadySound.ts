// Keeps the recording's sound as long as the time that really passed.
// Chrome's MP4 (AAC) recorder notes the time of the first piece of sound only, then counts samples. If a sound card or
// capture card runs a little slow or fast, or pieces are lost on a busy computer, the sound slips further from the picture
// the longer the recording is, and the file holds no trace of it. So the samples are matched to their own times first.

const STEP = 480;        // pieces are about this many samples (10 ms); a longer piece gets more correction
const WINDOW = 0.25;     // seconds of pieces to look at, so one late time stamp changes nothing
const JUMP = 0.04;       // more than this missing (or too much) is put right at once
const DRIFT = 0.002;     // more than this is put right slowly, one sample in 480: too little to hear

export type Channels = Float32Array[];

// Stretches or shrinks a piece to n samples (n differs from its length by very little)
export function fit(ch: Float32Array, n: number): Float32Array {
  if (n === ch.length) return ch;
  const out = new Float32Array(n);
  const k = n > 1 ? (ch.length - 1) / (n - 1) : 0;
  for (let i = 0; i < n; i++) {
    const x = i * k, a = Math.floor(x), b = Math.min(a + 1, ch.length - 1);
    out[i] = ch[a] + (ch[b] - ch[a]) * (x - a);
  }
  return out;
}

export class SteadySound {
  private start: number | null = null;   // time of the first sample, in seconds
  private written = 0;                   // samples given out or waiting in rest
  private block = 0;                     // every piece given out has the first piece's length: Chrome's recorder starts
  private rest: Channels = [];           // its encoder again when the length changes, and loses what was in it
  private recent: { off: number; secs: number }[] = [];
  private readonly rate: number;
  constructor(rate: number) { this.rate = rate; }

  // Takes a piece and its time (seconds). Gives the pieces to record, each with its own time.
  push(time: number, chans: Channels): { time: number; chans: Channels }[] {
    const len = chans[0]?.length ?? 0;
    if (!len) return [];
    this.start ??= time;
    this.block ||= len;
    // How far the samples given out are behind (+) or ahead (-) of this piece's time
    this.recent.push({ off: time - this.start - this.written / this.rate, secs: len / this.rate });
    let span = this.recent.reduce((s, r) => s + r.secs, 0);
    while (this.recent.length > 1 && span - this.recent[0].secs >= WINDOW) span -= this.recent.shift()!.secs;
    if (span < WINDOW) return this.give(chans);
    const offs = this.recent.map((r) => r.off);
    const least = Math.min(...offs), most = Math.max(...offs);
    if (least > JUMP) {   // sound is missing: silence in its place
      this.recent = [];
      const n = Math.round(least * this.rate);
      return [...this.give(chans.map(() => new Float32Array(n))), ...this.give(chans)];
    }
    if (most < -JUMP) {   // more sound than time: leave this piece out
      this.recent.forEach((r) => { r.off += len / this.rate; });
      return [];
    }
    const mean = offs.reduce((s, o) => s + o, 0) / offs.length;
    const by = Math.abs(mean) > DRIFT ? Math.sign(mean) * Math.max(1, Math.round(len / STEP)) : 0;
    if (by && len + by > 1) {
      this.recent.forEach((r) => { r.off -= by / this.rate; });
      return this.give(chans.map((c) => fit(c, len + by)));
    }
    return this.give(chans);
  }

  private give(chans: Channels) {
    let from = this.written - (this.rest[0]?.length ?? 0);   // where the waiting samples start
    this.written += chans[0].length;
    const all = this.rest[0]?.length ? chans.map((c, i) => {
      const old = this.rest[i] ?? this.rest[0], j = new Float32Array(old.length + c.length);
      j.set(old); j.set(c, old.length);
      return j;
    }) : chans;
    const out: { time: number; chans: Channels }[] = [];
    let at = 0;
    for (; at + this.block <= all[0].length; at += this.block, from += this.block) {
      out.push({ time: this.start! + from / this.rate, chans: all.map((c) => c.slice(at, at + this.block)) });
    }
    this.rest = all.map((c) => c.slice(at));
    return out;
  }
}

// Not in every TypeScript library: Chrome and Edge only
interface TrackIO {
  MediaStreamTrackProcessor?: new (o: { track: MediaStreamTrack; maxBufferSize?: number }) => { readable: ReadableStream };
  MediaStreamTrackGenerator?: new (o: { kind: "audio" }) => MediaStreamTrack & { writable: WritableStream };
}

export interface Steady { track: MediaStreamTrack; close(): void }

// The microphone track with its samples matched to real time. Browsers without the tools for it, or a worker that does
// not start, keep the plain track: a recording never waits long and never loses its sound for this.
// The work is done in a worker, so a busy page does not lose sound. The track itself is read, not a copy, so Mute works.
export async function steadyTrack(mic: MediaStreamTrack): Promise<Steady> {
  const plain = { track: mic, close: () => undefined };
  const { MediaStreamTrackProcessor: Processor, MediaStreamTrackGenerator: Generator } = globalThis as unknown as TrackIO;
  if (!Processor || !Generator || typeof Worker === "undefined") return plain;
  let worker: Worker | null = null;
  try {
    const w = worker = new Worker(new URL("./steadySound.worker.ts", import.meta.url), { type: "module" });
    // Waits for the worker, then for its first sound: the recorder lines both tracks up at its start, so sound that
    // begins a moment after the picture would stay early for the whole recording
    const heard = (what: string, ms: number) => new Promise<void>((ok, no) => {
      const late = setTimeout(no, ms);
      w.onmessage = (e) => { if (e.data === what) { clearTimeout(late); ok(); } };
      w.onerror = () => { clearTimeout(late); no(); };
    });
    await heard("ready", 2000);
    const out = new Generator({ kind: "audio" });
    const from = new Processor({ track: mic, maxBufferSize: 500 }).readable;   // about 5 seconds of room
    w.postMessage({ from, to: out.writable }, [from, out.writable]);
    await heard("sound", 2000);
    return { track: out, close: () => { w.postMessage("stop"); out.stop(); setTimeout(() => w.terminate(), 1000); } };
  } catch {
    worker?.terminate();
    return plain;
  }
}
