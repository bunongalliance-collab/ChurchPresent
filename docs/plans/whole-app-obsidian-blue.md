# Plan: Obsidian Blue across the whole NauBrah app

Status: DRAFT for approval. No app code has changed by this plan. The Scripture page work (scoped `.sc`) is separate and already in the worktree.

## Problem and user
Every page of the church app (team, congregation, pastors, admins) uses the indigo/emerald look from `DESIGN.md`. The team wants one visual system, Obsidian Blue, from the approved Scripture sample (`gemini-code-1798160541405.html`), applied everywhere. Users: the worship team on laptop and phone, the congregation on phones (Nau Mpro, Bible reader), pastors and admins.

## Reconciliations (decided before building)
1. **DESIGN.md becomes the single source of truth for Obsidian Blue.** Accent `#3b82f6` (fills), hover `#2563eb`, soft `rgba(59,130,246,0.16)`, border `rgba(96,165,250,0.45)`, and `--accent-text` for words and icons. The old indigo rules (`#4F46E5`, `#4338CA`, `#A5B4FC`, `#5B5CE6`) are replaced in `DESIGN.md` and its sidecar. The Scripture sample and the other pages then follow one rule. Brand note: PRODUCT.md and DESIGN.md mention indigo; the owner must confirm the change of brand colour.
2. **No coloured bar down one side of a card.** The lower-third slide label (`.slide-card.lower-third .slide-card-text`, `border-left: 3px`) and the mobile tab underline (`.m-tab.active`, inset top bar) are replaced by a full thin outline and a tint (for example `1px solid var(--accent-border)` plus `background: rgba(5,8,17,0.82)`). This follows DESIGN.md's "Whole Outline Rule". Anywhere else with a one-sided border is listed in the audit step and changed the same way.
3. **Shared navbar fix and the 12px floor.** The navbar fix (no clipping of "Program" next to "Apps ▾", using the existing mask fade and `flex-shrink: 0` on the actions) is in the plan for `NavBar.tsx`. The 12px minimum text size is applied on the Scripture page now (done: all sub-12px sizes in the `.sc` block raised to 12px), and on every other page during the build.

## Behaviour (what changes)
- Colours, borders, surfaces, buttons, inputs, tabs, cards, toasts and modals take the Obsidian Blue tokens. Light mode stays the default; dark mode is the obsidian palette. Both modes follow the token file.
- Layout does not change. Panes, columns, navigation order, the mobile 1/2/3 switcher, the sticky mini-stage and the Format Sheet keep their current structure. Only colours, radii and outlines change, plus the navbar overflow fix.
- Text floor: no interface text below 12px on any page.

## Screens (every route, checked)
Home (`#`), Lyric (`#lyrics-v2`), Readings (`#readings-v2`), Scripture (`#scripture`), Service Slides (`#service`), Program (`#program`), Builder (`#builder`), Presentations (`#presentations`), Projector (`#projector`), Thumbnail (`#thumbnail`), Prayer (`#prayer`), Notes (`#notes`), Team (`#team`), Members (`#members`), Pastor (`#pastor`), Live (`#live`), Nau Mpro reader (`/nau-mpro/`), Nau Brah Ndu Ngơi reader (`/nau-brah-ndu-ngoi/`), plus every modal, drawer and popover on them.

Out of scope unless the owner adds them: the printed program PDF (`programPdf.ts`, print burgundy is kept for print), the projector's own photo backgrounds, and the Bunong Bible text itself.

## Data
No storage, Supabase or key change. Browser keys and `lib/accountData.ts` are untouched. Preferences (light or dark) keep their current key.

## Code map
- `app/src/index.css`: colour tokens at the top (light and dark, `:root` and `html[data-theme]`), plus the global rules that set colours. 400 hard-coded hex values; the plan replaces the colour ones with tokens, page by page, and keeps the print colours.
- `app/src/components/NavBar.tsx` (classes `tn-*`): overflow fix only.
- `app/src/components/FormatRow.tsx`, `FormatCard.tsx`, `PhotoBackground.tsx`: colour classes only; props and handlers are not changed.
- `app/src/pages/*.tsx`: 7 files contain hard-coded hex colours (listed by grep at build time); each is moved to a token.
- `DESIGN.md` and its sidecar: accent and text rules, in one edit.
- Left alone: `lib/*` logic, handlers, IDs, routes, exports, `programPdf.ts` print styling, Supabase.

## Defaults
Existing content looks the same apart from colours. Saved presentations, programs and studies show the new colours; no data changes.

## Risks
- **Contrast:** white text on `#3b82f6` is below 4.5:1 for small text. Buttons use 600 weight at 12–13px. Check each primary button; if it fails, use `--accent-hover` (`#2563eb`) for text-bearing fills, which the plan proposes after the contrast check.
- **Brand change:** indigo is part of the church's identity in DESIGN.md. Owner confirmation needed (reconciliation 1).
- **Hidden hard-coded colours** in the 400 hex values and inline styles. Found by a grep pass and a page-by-page look.
- **Light and dark** may drift: each page is checked in both.
- **Mobile:** the navbar change and the 16px input rule on phones must not move controls under the camera or the bottom bar.

## Tests
- `npx tsc -b` and `npx vitest run` from `app/` (must pass).
- Playwright e2e for every page that changes, on the `desktop` and `phone` projects.
- Browser check of every route at desktop and phone width, light and dark: active, hover, selected and focus states; no horizontal scroll; no page errors; every control present (a control list is compared before and after each page).
- Contrast check of primary buttons and small text (report the numbers).
- Phone: `getBoundingClientRect` for the top and bottom bars and any open panel.

## Rollout and undo
- Stage 1: tokens and `DESIGN.md` (one commit, no visual change until the tokens are used).
- Stage 2: shared shell (navbar overflow fix, command bar, auth bar, status bar, mobile switcher), checked on every page.
- Stage 3: pages in this order: Scripture, Lyric, Readings, Service, Program, Builder, Presentations, Projector, Thumbnail, Prayer, Notes, Team, Members, Pastor, Live, the two readers.
- Each stage passes its checks before the next. Undo: revert the stage's commit; no data to undo.
- Nothing is committed or pushed until the owner asks.

## Out of scope (by name)
- The printed program PDF colours and layout.
- New features, buttons or pages.
- Changes to logic, storage, auth, Supabase, exports or the projector's output.
- Changes to the Bunong Bible text and its typography.

## Questions for approval
1. Approve the three reconciliations (DESIGN.md indigo replaced; one-sided bars replaced with outlines; navbar fix and 12px floor).
2. Confirm the brand change from indigo to Obsidian Blue for the whole church app.
3. Approve the stages and the order of pages, and commit only when asked.
