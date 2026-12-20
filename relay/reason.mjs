// Turns ffmpeg's messages into the short reason the browser shows when the stream ends: the last real error lines,
// without the header noise ffmpeg prints after a failure.
const NOISE = /Failed to update header|Last message repeated/;

export function ffmpegReason(lines) {
  const kept = lines.map((l) => l.trim()).filter((l) => l && !NOISE.test(l));
  return kept.slice(-3).join(" | ").slice(-400);
}
