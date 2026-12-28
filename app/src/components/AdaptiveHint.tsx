import type { AdaptiveField } from "../lib/adaptive/useAdaptiveField";

// A small line by a field: what was filled in (with Undo), or a suggestion to tap. Nothing when unsure.
// label: the value in words, when the field stores an id
export default function AdaptiveHint({ field, name, label = field.value }: { field: AdaptiveField; name: string; label?: string }) {
  if (!field.mode || !label) return null;
  return field.mode === "autofill"
    ? <span className="adh" role="status"><span>Filled in: <b>{label}</b></span><button type="button" className="adh-undo" onClick={field.undo} aria-label={`Undo ${name}: ${label}`}>Undo</button></span>
    : <button type="button" className="adh adh-chip" onClick={field.pick} aria-label={`Use ${label} as the ${name}`}><span>Use <b>{label}</b></span></button>;
}
