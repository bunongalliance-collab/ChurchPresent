# Plan: Scripture page, Obsidian Blue studio look and one Format Card

Status: DRAFT, waiting for approval. No app code has changed.

## Problem and user
Scripture page (`#scripture`, `app/src/pages/Scripture.tsx`). A church team member picks a passage, checks the words, formats them, then previews, presents or exports. The reference sample (`gemini-code-1798160541405.html`) shows the target look: deep blue surfaces, radial slide cards, tabular counters and one grouped Format Card.

## Correction (found after approval, before the sample)
The plan above missed that Scripture already has a desktop format row, `components/FormatRow.tsx` (B, I, U, vertical position, alignment, text and highlight colours, size, and a Style menu with theme, photo, auto size, clear and reset). The phone uses `FormatCard.tsx`. The Format Card is therefore not a new control: it is a regrouping of two existing components that share the same handlers. The sample must be built from these two components' real markup, not from the reference HTML. Stage 2 becomes: choose whether the desktop row or the phone sheet is the one to regroup. Break+ and the Surface/Align duplicate removal stay as planned. This needs a decision before the sample is built (see questions).

## What already exists (read first)
- Three panes: slide list (step 1), editor (step 2), preview (step 3). Mobile uses `lf-stop` steps and a mini stage.
- A format card already exists: `components/FormatCard.tsx` (full) and `components/FormatRow.tsx` (inline row). It already holds bold, italic, underline, colours, theme, photo, scrim, size and reset.
- Presentation Settings is a `<details>` block (`sc-presentation`) with alignment, vertical, aspect, font, size, colours and checkboxes.
- Slides are a list of separate slides. The app has no `---` break in the text. A new slide is added with "+ Passage / + Custom / + Point". So Break+ has to map onto that model, not onto the sample's `---` text marker.
- Styles for the page are in `app/src/index.css` (`sc-*`, `lv2-*`), with colour tokens at the top. Tokens are shared by every page.

## Behaviour (what changes)
1. Shell: a deep blue surface for the Scripture page only (new `--sc-*` tokens scoped to `.sc`). Radial slide cards in the preview. Tabular numbers on counters. Other pages keep their current tokens.
2. Format Card: one card in step 2 that groups
   - Row 1 (core): B, I, U, size (A−, pt input, A+, Reset) and **Break+**.
   - Popovers: Alignment (horizontal and vertical), Colours (text and highlight), Surface (Satin, Matte, Dark, Velvet, Plain, Theme swatches, + Background photo).
   The card calls the same `update(...)` and `setLook(...)` handlers. Presentation Settings keeps its own controls. The Surface and Align duplicates are removed from Presentation Settings only if you approve (see question 2).
3. Break+: inserts a manual slide break at the cursor. In this app that means splitting the current slide into two at the cursor row, so both halves keep the same format. Existing manual breaks are kept. Auto-split still runs for long text.

## States
- Empty (no slide): card disabled, "Pick a slide on the right to edit it".
- Loading (fetch): controls disabled, as now (`busy`).
- Error (fetch fails): unchanged message.
- Offline / signed out: unchanged (save and Add to Presentation stay as they are).
- No permission: unchanged.
- Very long text: a single word wider than the slide wraps (existing rule); the size controls never shrink text below the app's existing limits.

## Screens
- Desktop (≥ 1180px): three panes as now.
- Phone (< 900px): mobile switcher 1/2/3 and mini stage stay. The Format Card becomes the collapsible sheet (existing `format-sheet` pattern).
- Sample (required by CLAUDE.md before any visible change): a published sample of the Scripture page with the new shell, Format Card and Break+ row, using the same CSS classes the build will use. It is shown and approved before Stage 1. The reference HTML is the visual target.

## Data
- No storage change. Study data, `fmt` and `look` keep their shapes. Break+ edits the slide list (already saved by the existing code path).
- No Supabase change, no migration.
- No new browser key (no new persistent data).

## Code map
- Change: `app/src/pages/Scripture.tsx` (only the markup of the Format Card and the Break+ handler; no logic changes to fetch, save, export or present).
- Change: `app/src/components/FormatCard.tsx` and `FormatRow.tsx` (group into row 1 and popovers, add Break+ button).
- Change: `app/src/index.css` (scoped `.sc` tokens and the card styles only, under the Scripture block near line 1307).
- Left alone: `lib/slides.ts`, `lib/richeditor.ts`, `RichTextBox.tsx`, Bible fetching, auth, study persistence, `downloadPptx`, Present mode, keyboard shortcuts, other pages and their tokens.

## Defaults
Existing studies and slides look the same, with the new surface. A slide with no `fmt` uses the current defaults (Satin, 58 pt).

## Risks
- Scoped tokens could leak to shared components (FormatCard is used by Readings and Lyric). Check: grep the other pages that import FormatCard, and check them in the browser.
- Break+ on a slide with a manual size or photo must copy that format to the new slide. Check with a unit test.
- Mobile sheet height on short phones. Check with `getBoundingClientRect` that the card, its buttons and the bottom switcher are on screen.

## Tests
- `npx tsc -b` and `npx vitest run` from `app/`.
- New unit test for Break+ (splits at cursor, keeps existing breaks, copies format).
- Playwright e2e for the Scripture page on `desktop` and `phone` projects: fetch, B/I/U, size, Break+, present, export button present.
- Browser check at desktop and phone width, light and dark, active and hover states, no horizontal scroll, no page errors.

## Rollout and undo
- Stage 1: scoped tokens and shell (CSS only). Stage 2: Format Card grouping. Stage 3: Break+ and tests. Each stage passes its checks before the next.
- Undo: revert the three files for the stage; no data changes to undo.
- No migration to run.

## Out of scope
- No sample page, demo route, sandbox file or nav entry.
- No change to the navbar, the other pages, the Bible reader, or the `---` text marker.
- No change to Presentation Settings beyond what you approve in question 2.
- No change to export logic, Present mode or shortcuts.

## Questions for approval
1. Approve this plan (scoped to the Scripture page, Break+ as a slide split).
2. Presentation Settings: keep Alignment and Surface there too (duplicated), or remove them so the Format Card is the single place? (Recommended: remove the duplicates; the card is the one place.)
3. Build in three stages with a commit only when you ask?
