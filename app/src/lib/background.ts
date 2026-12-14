// The background of a lyric slide: a solid colour, or a photo with a dark layer over it (the text sits above both).
// Used by the Lyric preview, its thumbnails and the projector (renderStage), so all three look the same.

export const DEFAULT_SCRIM = 0.45; // the dark layer's strength: 0 (none) to 0.7 (strong)
export const MAX_SCRIM = 0.7;

// The calm built-in backgrounds, shipped with the app in public/backgrounds (no upload needed)
export const BUILT_IN_BACKGROUNDS = [
  { id: "crimson-satin", label: "Crimson satin" },
  { id: "green-satin", label: "Green satin" },
  { id: "crimson-velvet", label: "Crimson velvet" },
  { id: "wine-velvet", label: "Wine velvet" },
  { id: "dawn", label: "Dawn" },
  { id: "sage", label: "Sage" },
  { id: "linen", label: "Linen" },
  { id: "mist", label: "Mist" },
  { id: "dusk", label: "Dusk" },
  { id: "night", label: "Night" },
] as const;
export const builtInPath = (id: string) => `/backgrounds/${id}.jpg`;

// Only a web address (our Supabase photo bucket) or one of the built-in backgrounds is allowed into the CSS.
// Anything else falls back to the colour.
export function safePhotoUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (BUILT_IN_BACKGROUNDS.some((b) => builtInPath(b.id) === url)) return url;
  if (!/^https:\/\//i.test(url)) return null;
  if (/["'()\\\s<>]/.test(url)) return null;
  return url;
}

export function clampScrim(scrim: number | null | undefined): number {
  if (typeof scrim !== "number" || Number.isNaN(scrim)) return DEFAULT_SCRIM;
  return Math.min(MAX_SCRIM, Math.max(0, scrim));
}

// The CSS background for a slide. With no photo it is the colour alone, exactly as before.
export function slideBackground(color: string, photo?: string | null, scrim?: number | null): string {
  const url = safePhotoUrl(photo);
  if (!url) return color;
  const s = clampScrim(scrim);
  return `linear-gradient(rgba(0, 0, 0, ${s}), rgba(0, 0, 0, ${s})), url("${url}") center / cover no-repeat, ${color}`;
}

// The photo cropped to the slide's 16:9 shape, as a JPEG data address (the same crop the preview uses: fill, centred).
// PowerPoint stretches a background to fit, so the photo is cropped first to keep its proportions.
export async function coverPhoto(url: string, w = 1920, h = 1080): Promise<string> {
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.src = url;
  await img.decode();
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No canvas");
  const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const dw = img.naturalWidth * scale;
  const dh = img.naturalHeight * scale;
  ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
  return canvas.toDataURL("image/jpeg", 0.9);
}
