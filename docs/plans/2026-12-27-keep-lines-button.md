# Keep lines button: short design

**Status:** approved and built.

## Why
A Return someone types already shows on the slide. In older and pasted text the box shows line breaks that the slide
ignores, because the app can't tell which were intentional. The person decides, one song at a time.

## Approaches
- **A. A "Keep lines" button (picked by the user).** Saved slides stay as they are until it is pressed. Costs one button.
- **B. The slide always matches the box.** No button, but every saved hymn would change at once.
- **C. Indent wrapped lines.** Shows where a Return is, but changes every slide with a wrapped line and doesn't fix old text.

## What the person sees
- **Keep lines** sits beside Break+ on Lyric, Readings and Scripture, desktop and phone.
- Press: every line in the box starts a new line on the slide. The button is lit.
- Press again: puts the lines back as they were before the press. If the text was edited or reopened since, all its
  lines flow together, including typed Returns.
- Lit whenever every line is already kept, so a freshly typed song shows it lit. Greyed out when there is only one line.
- An empty line still starts a new slide. A line too long for the slide still wraps. Text size never shrinks, so a song
  with many short lines may use more slides.
- Section labels (Verse 1) and bullet or numbered lists are not changed.
- Scripture: works on the selected passage slide. Custom slides already keep their lines, so it is not shown there.

## Saving
- It is an edit like any other: Present uses it at once, and Save keeps it. Someone else's song is saved as a copy, as now.
- Uses the invisible line mark already in the text. No database change and no new browser key.

## Code
- `lib/hardLines.ts`: `keepAll(text)`, `flowAll(text)`, `allKept(text)`, with unit tests.
- `LyricsV2.tsx`, `ReadingsV2.tsx`, `Scripture.tsx` and the shared toolbar: the button, next to Break+.
- `CLAUDE.md`: one line under the Lyric slide rules. The slide layout code does not change.

## Risks and checks
- Song slides must not change without a press: the existing layout tests stay as they are.
- The phone toolbar must have room: measured at 390 px, light and dark.
- Browser tests, phone and desktop, on each page: press, press again, empty line, save and reopen; PowerPoint read back.

## Order
1. Sample page of the button, lit, unlit and greyed out, for approval. 2. Build. 3. Tests and report.
Commit and push only when asked. Undo: revert the commit; kept lines already saved stay on the slides.

## Not included
Changing all songs at once, indenting wrapped lines, lists, text size changes.
