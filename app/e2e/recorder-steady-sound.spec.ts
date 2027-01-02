import { expect, test } from "@playwright/test";
import { pickSlate } from "./pick-slate";

// The recording's sound is as long as the time that passed, also with a slow sound card (lib/recorder/steadySound.ts)
test.use({
  permissions: ["camera", "microphone"],
  launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
});

test("the recorder gets the matched sound, and Mute silences it", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker;
    const w = window as unknown as { MediaRecorder: typeof MediaRecorder; got: MediaStream | null };
    w.got = null;
    w.MediaRecorder = class extends w.MediaRecorder { constructor(s: MediaStream, o?: MediaRecorderOptions) { super(s, o); w.got = s; } };
  });
  await page.goto("/#live");
  const start = page.getByRole("button", { name: "Start recording" }).first();
  await expect(start).toBeEnabled({ timeout: 15000 });
  await start.click();
  await pickSlate(page, "No slate");
  await page.waitForFunction(() => !!(window as unknown as { got: MediaStream | null }).got);
  // The loudest sample the recorder's own track gives in the next seconds (the pretend microphone beeps once a second)
  const loudest = () => page.evaluate(async () => {
    const t = (window as unknown as { got: MediaStream }).got.getAudioTracks()[0];
    const ctx = new AudioContext(), a = ctx.createAnalyser(), buf = new Float32Array(2048);
    a.fftSize = 2048;
    ctx.createMediaStreamSource(new MediaStream([t])).connect(a);
    await new Promise((r) => setTimeout(r, 400));   // past what was on its way
    let top = 0;
    for (const end = performance.now() + 2500; performance.now() < end; await new Promise((r) => setTimeout(r, 15))) {
      a.getFloatTimeDomainData(buf);
      for (const v of buf) top = Math.max(top, Math.abs(v));
    }
    await ctx.close();
    return { top, kind: t.constructor.name };
  });
  const on = await loudest();
  expect(on.kind).toBe("MediaStreamTrackGenerator");
  expect(on.top).toBeGreaterThan(0.01);
  await page.getByRole("button", { name: /Mute the mic/ }).first().click();
  expect((await loudest()).top).toBeLessThan(0.001);
  await page.getByRole("button", { name: "Stop recording" }).first().click();
  await expect(page.getByRole("status").filter({ hasText: /^Saved/ })).toBeVisible();
  expect(errors).toEqual([]);
});

test("a sound card that gives too few samples still gives a full recording", async ({ page }) => {
  await page.goto("/#live");
  const r = await page.evaluate(async () => {
    const w = window as unknown as {
      MediaStreamTrackGenerator: new (o: { kind: string }) => MediaStreamTrack & { writable: WritableStream };
      MediaStreamTrackProcessor: new (o: { track: MediaStreamTrack }) => { readable: ReadableStream<AudioData> };
    };
    // Says 48000 samples a second, gives 46560 (3% short)
    const card = new w.MediaStreamTrackGenerator({ kind: "audio" }), to = card.writable.getWriter(), t0 = performance.now() / 1000;
    let sent = 0;
    const timer = setInterval(() => {
      for (; sent / 46560 < performance.now() / 1000 - t0; sent += 480) {
        void to.write(new AudioData({ format: "f32", sampleRate: 48000, numberOfFrames: 480, numberOfChannels: 1, timestamp: (t0 + sent / 46560) * 1e6, data: new Float32Array(480) }));
      }
    }, 5);
    const path = "/src/lib/recorder/steadySound.ts";
    const { steadyTrack } = await import(/* @vite-ignore */ path);
    const s = await steadyTrack(card);
    const from = new w.MediaStreamTrackProcessor({ track: s.track }).readable.getReader();
    let first = 0, last = 0, samples = 0, sizes = new Set<number>();
    for (const end = performance.now() + 6000; performance.now() < end;) {
      const { value } = await from.read();
      if (!value) break;
      first ||= value.timestamp; last = value.timestamp; samples += value.numberOfFrames; sizes.add(value.numberOfFrames);
      value.close();
    }
    clearInterval(timer); s.close();
    return { short: (last - first) / 1e6 - samples / 48000, behind: performance.now() / 1000 - last / 1e6, seconds: samples / 48000, sizes: [...sizes] };
  });
  expect(r.seconds).toBeGreaterThan(5.5);          // 3% short would be under 5.9 and falling behind
  expect(Math.abs(r.short)).toBeLessThan(0.03);    // the samples and their times agree
  expect(r.behind).toBeLessThan(0.15);
  expect(r.sizes).toEqual([480]);                  // another size would start Chrome's encoder again
});
