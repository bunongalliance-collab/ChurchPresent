# Slide and theme default: Obsidian (approved)

**Problem and user:** everyone who builds a slide, deck or program. New slides start on flat navy `#213648` or black; they should start on the Obsidian gradient.

**Behaviour**
- The default slide background is the token `obsidian`, drawn as `radial-gradient(circle at 20% 18%, #14264a 0%, #091124 68%, #050811 100%)` over a `#060912` fallback.
- It is the first theme chip in the picker (Obsidian, text `#F1F5F9`, number `#F59E0B`).
- Slides get a 1px hairline a shade lighter than the canvas (`rgb(147 197 253 / 0.18)`).
- Saved decks and programs keep their own colour. Only new defaults change.

**Screens:** Lyric, Scripture, Readings, Presentation Builder, Service Slides, theme chips in FormatRow and FormatCard, Projector, preview thumbnails.

**Data:** no storage change. Existing `bg` values stay hex strings. The token is stored as `"obsidian"` only when it is chosen or is the default.

**Code map**
- `lib/background.ts`: `OBSIDIAN_BG`, `OBSIDIAN_GRADIENT`, `OBSIDIAN_SOLID`, `solidColor`; `slideBackground` draws the gradient for the token.
- `lib/richtext.ts`: `contrastText` reads the token as `#091124`.
- `lib/slides.ts`: Obsidian first in `COLOR_PRESETS` and `PICKER_PRESETS`.
- `lib/pptx.ts`: export uses the solid `#091124` (PowerPoint cannot take the gradient here).
- `lib/serviceDeck.ts`, `pages/LyricsV2.tsx`, `pages/Scripture.tsx`, `pages/ReadingsV2.tsx`, `pages/Builder.tsx`: default colour.
- `components/FormatRow.tsx`, `components/FormatCard.tsx`, `pages/Scripture.tsx`: swatches go through `slideBackground`.
- `index.css`: hairline rule at the end.

**Defaults:** a new slide, deck or Scripture study starts on Obsidian. Old ones are unchanged.

**Risks**
- A `.pptx` export shows solid `#091124` rather than the gradient: accepted, and stated in the report.
- Any code that reads a slide colour as hex must use `solidColor` or `contrastText`. Checked: the pptx export, the Scripture colour input, the Lyric projector payload.

**Tests:** `lib/obsidian.test.ts`; `serviceDeck.test.ts` default updated to `obsidian`; full `vitest` and `playwright` on desktop and phone.

**Out of scope:** Thumbnail canvas defaults (its own engine), print PDF colours (`programPdf.ts`), semantic list borders, and the Recorder and video black backdrops.

**Rollout and undo:** one commit's worth of changes; to undo, set `OBSIDIAN_BG` back to `#213648` in `background.ts` and the default sites above.
