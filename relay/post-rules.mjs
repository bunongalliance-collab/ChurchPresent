// Pure rules for posting a finished recording to a Facebook Page: no files and no network, so they can be tested on their own.

import { ffmpegReason } from "./reason.mjs";

export const TITLE_LIMIT = 200;
export const MAX_SECONDS = 4 * 3600;               // Facebook's reported limit for a Page video
export const MAX_BYTES = 9.5e9;                    // Facebook's reported limit is 10 GB; stay a little under it
export const TARGET_BPS = 8_000_000;               // the picture in the smaller copy (about 4 GB an hour)
const AUDIO_BPS = 160_000;
const SPARE_BYTES = 500e6;                         // never fill the disk completely

export const cleanPostTitle = (s) => String(s ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, TITLE_LIMIT);

// An MP4 that Facebook takes as it is, is only repacked: quick, light, and the same picture. One over Facebook's size, or
// not MP4 with the usual H.264 picture (some browsers put others in an .mp4), is encoded again. Returns { encode, videoBps, bytes } with the size to expect.
export function prepPlan({ size, seconds, name, usual = true }) {
  const secs = Math.max(1, seconds);
  const mp4 = /\.mp4$/i.test(name);
  if (mp4 && usual && size <= MAX_BYTES) return { encode: false, videoBps: 0, bytes: size };
  const videoBps = Math.floor(Math.min(TARGET_BPS, (MAX_BYTES * 8 * 0.95) / secs - AUDIO_BPS));
  return { encode: true, videoBps, bytes: Math.ceil(((videoBps + AUDIO_BPS) * secs) / 8) };
}

// Reads ffmpeg's description of a file: an H.264 picture. The sound is made again in any case.
export const usualCodecs = (said) => /Video: h264\b/.test(said);

// A recording may be running at the same time, so encoding uses half the processor at most, and repacking reads the file
// at 20 times its playing speed (an hour in 3 minutes) instead of taking the whole disk
export function ffmpegArgs(plan, from, to, cores = 2) {
  const threads = ["-threads", String(Math.max(1, Math.floor(cores / 2)))];
  const picture = plan.encode
    ? ["-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-maxrate", String(plan.videoBps), "-bufsize", String(plan.videoBps * 2), "-pix_fmt", "yuv420p"]
    : ["-c:v", "copy"];
  // A recording can have stretches with no sound data in it. A player that ignores the times written in the file plays the
  // sound after each one too early, so the stretches are filled with silence. Light work, also during a recording.
  const sound = ["-c:a", "aac", "-b:a", String(AUDIO_BPS), "-af", "aresample=async=1:first_pts=0",
    // The picture may start, or freeze, seconds after the sound: ffmpeg gives up after 128 waiting pieces of sound otherwise
    "-max_muxing_queue_size", "100000"];
  return ["-y", "-loglevel", "error", "-nostats", "-progress", "pipe:1", ...(plan.encode ? threads : ["-readrate", "20"]), "-i", from, ...picture, ...sound, ...(plan.encode ? threads : []), "-movflags", "+faststart", to];
}

// Why a file can't be taken, or "" when it can
export function refuse({ size, seconds, name, free }) {
  if (!Number.isFinite(size) || size <= 0) return "The recording is empty.";
  if (!Number.isFinite(seconds) || seconds <= 0) return "The recording's length is unknown.";
  if (seconds > MAX_SECONDS) return "Facebook takes videos up to 4 hours long. This one is longer.";
  if (free < size + prepPlan({ size, seconds, name }).bytes + SPARE_BYTES) return "Not enough space on this computer to prepare the video. Your saved recording is not touched.";
  return "";
}

// What to do about an answer from Facebook: "auth" (connect the Page again), "wait" (try again by itself) or "stop"
export function errorKind(status, fb) {
  const c = Number(fb?.code);
  if (c === 190 || c === 102 || c === 10 || (c >= 200 && c < 300)) return "auth";
  if (fb?.is_transient || [1, 2, 4, 17, 32, 613].includes(c) || (c >= 80000 && c < 80100) || status >= 500 || status === 429) return "wait";
  return "stop";
}

export const retryDelay = (tries) => Math.min(60_000, 2000 * 2 ** Math.min(tries, 5));

// Why ffmpeg could not make the copy, in plain words where the cause is known, otherwise its own last lines without the
// file paths. unusual: the cause may be in how the file is packed, so encoding it again is worth a try.
export function prepReason(said, code, files = []) {
  let text = String(said ?? "");
  for (const f of files) text = text.split(f).join("the recording");
  if (/No space left/i.test(text)) return { reason: "This computer's disk is full. Free some space, then press Try again.", unusual: false };
  if (/Permission denied/i.test(text)) return { reason: "Windows did not let the helper save the copy. Allow ffmpeg.exe in the antivirus, then press Try again.", unusual: false };
  if (/Cannot allocate memory|malloc/i.test(text)) return { reason: "This computer ran out of memory. Close other programs, then press Try again.", unusual: false };
  const own = ffmpegReason(text.split(/[\r\n]+/)).replace(/\[(\S+) @ [0-9a-fx]+\] /gi, "").slice(-200);
  return { reason: own ? `The video tool said: ${own}` : `The video tool stopped without a message (${code}).`, unusual: true };
}
