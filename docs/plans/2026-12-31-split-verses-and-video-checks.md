# Split verses, and the checks on what the video says

**Status:** built on 31 December 2026. The user said to build it without waiting for a sample or a plan approval.

## Split verses (Lyric page)
- **Problem:** a pasted song has no labels, or labels the app does not know ("1.", "Điệp khúc").
- **Behaviour:** one press labels the verses and the chorus. A song pasted with its English gets the English under each part. A note says what was found, with Undo. When it can't tell, it says what to do and changes nothing.
- **Why no AI:** qwen3.5:4b was given 8 songs (7 Bunong hymns, 1 English) with no gaps, twice with different instructions. The first run had 8 answers and the second 5 before it was stopped; none of the 13 was right, at 10 to 45 seconds each without a graphics card. The fixed rules label 328 of 330 hymns pasted with gaps, and 106 of 131 pasted without (the rest ask for an empty line, or are split differently: read the result).
- **Data:** none. The result is ordinary lyric text with labels and typed-line marks.
- **Undo:** the Undo button; remove `onSplit` from `LyricsV2.tsx` to switch it off.

## Checks (Live page, Get ready)
- **Church name:** missing, or not the church of the last recording here.
- **Slate:** none chosen, another day's program, no verse, no pastor. Getting ready picks today's program.
- **Title:** left from an earlier recording.
- Nothing blocks Record. Names and titles are not given to the AI. No change to the helper, so no new Windows setup.

## Out of scope
- Translating, a different look for the English, checks on phones, phone remote checks, database changes.
