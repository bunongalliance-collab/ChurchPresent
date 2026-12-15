import { useRef, useState, type ReactNode } from "react";
import { supabase } from "../lib/supabase";
import { currentChurchId } from "../lib/church";
import { BACKGROUND_GROUPS, MAX_SCRIM, builtInPath, clampScrim } from "../lib/background";

// The lyric background photo: pick a photo, see its dark layer strength, or remove it.
// Photos go to the church's folder in the shared 'lyric-backgrounds' bucket (supabase/lyric-backgrounds.sql),
// so the team sees the same photo. Only the church's editors can upload (the SQL checks that).

export const BACKGROUND_BUCKET = "lyric-backgrounds";
export const MAX_PHOTO_BYTES = 2 * 1024 * 1024; // 2 MB, the same limit as the logo
const TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

export interface PhotoBackgroundProps {
  photo: string | null;
  scrim: number;
  onPhoto: (url: string | null) => void;
  onScrim: (s: number) => void;
  themeSlot?: ReactNode; // the theme swatches, shown after the backgrounds and before the photo controls
}

// Short tab names, so the tabs fit on one line in a narrow column
const TAB_NAME: Record<string, string> = { "Satin waves": "Satin", "Matte waves": "Matte", "Dark and subtle": "Dark", "Velvet and satin photos": "Velvet", "Plain": "Plain" };

// The group of a built-in background, so its tab is open when the picker opens
function groupOf(photo: string | null): number {
  const i = BACKGROUND_GROUPS.findIndex((g) => g.items.some((b) => builtInPath(b.id) === photo));
  return i < 0 ? 0 : i;
}

export default function PhotoBackground({ photo, scrim, onPhoto, onScrim, themeSlot }: PhotoBackgroundProps) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [group, setGroup] = useState(() => groupOf(photo));
  const strength = Math.round(clampScrim(scrim) * 100);

  async function choose(file: File | undefined) {
    if (!file) return;
    setNote("");
    const ext = TYPES[file.type];
    if (!ext) { setNote("Use a JPG, PNG or WebP photo."); return; }
    if (file.size > MAX_PHOTO_BYTES) { setNote("That photo is over 2 MB. Try a smaller one."); return; }
    const church = currentChurchId();
    if (!church) { setNote("Pick your church first, so the photo is shared with the team."); return; }
    const client = supabase;
    if (!client) { setNote("Sign in to add a photo."); return; }
    setBusy(true);
    const path = `${church}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const { error } = await client.storage.from(BACKGROUND_BUCKET).upload(path, file, { contentType: file.type, upsert: false });
    setBusy(false);
    if (error) {
      setNote(/row-level|policy|not authorized|permission/i.test(error.message)
        ? "Only the church's editors can add a photo. Sign in with an editor account."
        : "The photo could not be saved. Check your connection and try again.");
      return;
    }
    const url = client.storage.from(BACKGROUND_BUCKET).getPublicUrl(path).data.publicUrl;
    onPhoto(url);
  }

  return (
    <div className="photo-bg" role="group" aria-label="Background photo">
      <div className="photo-bg-builtin" role="group" aria-label="Calm backgrounds">
        <div className="photo-bg-tabs" role="group" aria-label="Background group">
          {BACKGROUND_GROUPS.map((g, i) => (
            <button key={g.label} type="button" className="photo-bg-tab" aria-pressed={i === group} onClick={() => setGroup(i)}>{TAB_NAME[g.label] ?? g.label}</button>
          ))}
        </div>
        <div className="photo-bg-group-thumbs" role="group" aria-label={BACKGROUND_GROUPS[group].label}>
          {BACKGROUND_GROUPS[group].items.map((b) => {
            const path = builtInPath(b.id);
            return (
              <button key={b.id} type="button" className="photo-bg-thumb" aria-label={`${b.label} background`} aria-pressed={photo === path}
                title={b.label} style={{ backgroundImage: `url(${path})` }} onClick={() => onPhoto(path)} />
            );
          })}
        </div>
      </div>
      {themeSlot}
      {photo ? (
        <>
          <label className="photo-bg-strength">
            <span>Dark layer {strength}%</span>
            <input type="range" min={0} max={Math.round(MAX_SCRIM * 100)} step={5} value={strength}
              aria-label="Dark layer strength" onChange={(e) => onScrim(Number(e.target.value) / 100)} />
          </label>
          <button type="button" className="photo-bg-btn" onClick={() => onPhoto(null)}>Remove photo</button>
        </>
      ) : (
        <button type="button" className="photo-bg-btn" disabled={busy} onClick={() => input.current?.click()}>
          {busy ? "Saving photo…" : "Add background photo"}
        </button>
      )}
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden
        onChange={(e) => { void choose(e.target.files?.[0]); e.target.value = ""; }} />
      {note && <p className="photo-bg-note" role="status">{note}</p>}
    </div>
  );
}
