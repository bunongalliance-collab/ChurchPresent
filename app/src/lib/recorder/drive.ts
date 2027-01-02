// Free space on the drive that Windows is on, as the helper reports it. The browser does not tell a page which drive a
// recording goes to, so the words name the drive and let the person decide. A full drive loses the whole video.
export interface Drive { name: string; free: number }

const PLAN_HOURS = 2;             // enough for a service
const STOP_BELOW = 3e9;           // about a quarter of an hour at the highest quality
const gb = (b: number) => `${(b / 1e9).toFixed(b < 1e10 ? 1 : 0)} GB`;
const length = (min: number) => (min < 60 ? `${min} minutes` : `${Math.floor(min / 60)} h ${min % 60} min`);

// What to say, or "" when there is room. perHour: GB the recording takes in an hour
export function driveWarning(d: Drive | undefined, perHour: number, recording: boolean): string {
  if (!d || !Number.isFinite(d.free)) return "";
  const name = d.name ? `Drive ${d.name}` : "This computer's drive";
  if (recording) return d.free < STOP_BELOW ? `${name} is almost full: ${gb(d.free)} left. If this recording is saved there, press Stop now, or the whole video can be lost.` : "";
  if (d.free >= perHour * PLAN_HOURS * 1e9) return "";
  return `${name} has ${gb(d.free)} free, room for about ${length(Math.floor((d.free / 1e9 / perHour) * 60))} of video at this quality. Free some space, or save the recording on another drive.`;
}
