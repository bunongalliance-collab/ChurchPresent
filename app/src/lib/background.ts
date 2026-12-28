// The background of a lyric slide: a solid colour, or a photo with a dark layer over it (the text sits above both).
// Used by the Lyric preview, its thumbnails and the projector (renderStage), so all three look the same.

export const DEFAULT_SCRIM = 0.45; // the dark layer's strength: 0 (none) to 0.7 (strong)
export const MAX_SCRIM = 0.7;

// The calm built-in backgrounds, shipped with the app in public/backgrounds (no upload needed).
// The picker shows them in these groups, in this order. The first group is the newest.
export const BACKGROUND_GROUPS: { label: string; items: { id: string; label: string }[] }[] = [
  { label: "Satin waves", items: [
    { id: "satin-navy", label: "Navy satin" },
    { id: "satin-burgundy", label: "Burgundy satin" },
    { id: "satin-teal", label: "Teal satin" },
    { id: "satin-green", label: "Green satin waves" },
    { id: "satin-charcoal", label: "Charcoal satin waves" },
    { id: "satin-brown", label: "Brown satin waves" },
  ] },
  { label: "Matte waves", items: [
    { id: "matte-navy", label: "Navy matte" },
    { id: "matte-burgundy", label: "Burgundy matte" },
    { id: "matte-teal", label: "Teal matte" },
  ] },
  { label: "Dark and subtle", items: [
    { id: "deep-green-light", label: "Green light" },
    { id: "charcoal-shade", label: "Charcoal shade" },
    { id: "brown-band", label: "Brown band" },
    { id: "deep-green", label: "Deep green" },
    { id: "charcoal-grain", label: "Charcoal grain" },
    { id: "warm-brown", label: "Warm brown" },
  ] },
  { label: "Velvet and satin photos", items: [
    { id: "crimson-satin", label: "Crimson satin" },
    { id: "green-satin", label: "Green satin" },
    { id: "crimson-velvet", label: "Crimson velvet" },
    { id: "wine-velvet", label: "Wine velvet" },
  ] },
  { label: "Plain", items: [
    { id: "linen", label: "Linen" },
    { id: "night", label: "Night" },
  ] },
];
export const BUILT_IN_BACKGROUNDS = BACKGROUND_GROUPS.flatMap((g) => g.items);
// Taken out of the picker, but their files stay, so slides that already use them still show them
const RETIRED_IDS = ["dawn", "dusk", "mist", "sage"];
export const builtInPath = (id: string) => `/backgrounds/${id}.jpg`;

// Only a web address (our Supabase photo bucket) or one of the built-in backgrounds is allowed into the CSS.
// Anything else falls back to the colour.
export function safePhotoUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if ([...BUILT_IN_BACKGROUNDS.map((b) => b.id), ...RETIRED_IDS].some((id) => builtInPath(id) === url)) return url;
  if (!/^https:\/\//i.test(url)) return null;
  if (/["'()\\\s<>]/.test(url)) return null;
  return url;
}

export function clampScrim(scrim: number | null | undefined): number {
  if (typeof scrim !== "number" || Number.isNaN(scrim)) return DEFAULT_SCRIM;
  return Math.min(MAX_SCRIM, Math.max(0, scrim));
}

// Obsidian slide backgrounds: each theme is a token with its own gradient and a solid fallback
// (the solid one is used for export and anywhere a plain colour is needed; saved decks keep their own colour).
export const OBSIDIAN_BG = "obsidian";
const OBSIDIAN_FILLS: Record<string, { css: string; solid: string }> = {
  obsidian: { css: "radial-gradient(circle at 20% 18%, #14264a 0%, #091124 68%, #050811 100%), #060912", solid: "#091124" },
  "obsidian-slate": { css: "linear-gradient(160deg, #1e293b 0%, #0f172a 55%, #050811 100%), #060912", solid: "#0f172a" },
  "obsidian-ember": { css: "radial-gradient(circle at 80% 15%, #3b2412 0%, #1a1009 62%, #050811 100%), #060912", solid: "#1a1009" },
  "obsidian-emerald": { css: "radial-gradient(circle at 20% 85%, #123d33 0%, #0a1f1b 65%, #050811 100%), #060912", solid: "#0a1f1b" },
  "obsidian-violet": { css: "radial-gradient(circle at 75% 20%, #2e2157 0%, #120d26 65%, #050811 100%), #060912", solid: "#120d26" },
};
export const OBSIDIAN_GRADIENT = OBSIDIAN_FILLS.obsidian.css;
export const OBSIDIAN_SOLID = "#091124";
export const OBSIDIAN_FG = "#F1F5F9";
// Before Obsidian, untouched slides started on this navy and cream. Browsers still remember that pair, so where a page
// starts something new it becomes Obsidian; colours someone picked are kept. (The old "Navy and cream" theme was stored
// as #F5F2EA in capitals, so the exact match tells a pick from the old default.) Never used on a saved song, reading or study.
const OLD_BG = "#213648", OLD_FG = "#f5f2ea";
export function startLook<T extends { bg?: string; fg?: string }>(look: T): T {
  return look.fg === OLD_FG && (look.bg === OLD_BG || look.bg === OBSIDIAN_BG) ? { ...look, bg: OBSIDIAN_BG, fg: OBSIDIAN_FG } : look;
}
const fillOf = (c: string) => (Object.prototype.hasOwnProperty.call(OBSIDIAN_FILLS, c) ? OBSIDIAN_FILLS[c] : undefined);
export const isObsidian = (c: string) => fillOf(c) !== undefined;
export const solidColor = (c: string) => fillOf(c)?.solid ?? c;

// The CSS background for a slide. With no photo it is the colour alone (or the Obsidian gradient).
export function slideBackground(color: string, photo?: string | null, scrim?: number | null): string {
  const fill = fillOf(color)?.css ?? color;
  const url = safePhotoUrl(photo);
  if (!url) return fill;
  const s = clampScrim(scrim);
  return `linear-gradient(rgba(0, 0, 0, ${s}), rgba(0, 0, 0, ${s})), url("${url}") center / cover no-repeat, ${fill}`;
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

// The text colour that reads best on a built-in background: dark on the light linen, white on the rest.
// An uploaded photo, or no photo, returns null, so the page keeps the text colour it has.
const LIGHT_BUILT_IN = ["linen"];
export function photoTextColour(photo: string | null): string | null {
  if (!photo) return null;
  const isBuiltIn = BACKGROUND_GROUPS.some((g) => g.items.some((b) => builtInPath(b.id) === photo));
  if (!isBuiltIn) return null;
  return LIGHT_BUILT_IN.some((id) => builtInPath(id) === photo) ? "#1f2630" : "#ffffff";
}
