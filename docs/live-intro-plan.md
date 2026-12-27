# #live: intro slates, preview slate, audio ducking, recorder upgrades (plan)

Status: **draft, awaiting approval.** No app code changed yet.

## Decisions (confirmed by you)

- **Two slate types** for video: (A) **Pastor slate** (first called Full): church name, verse text, reference, date, image, pastor name. (B) **Standard slate** (first called Simple): church name and date only.
- **Designs:** the four styles (Editorial Broadcast, Cinema Letterbox, Kinetic Split, Glass Lower-Glow) are used for both slate types. The Thumbnail page's layouts and engine are **not** used.
- **Long text:** the verse text is fitted to the slate. If it is too long, it is cut with "…" at the last whole word that fits. Nothing is shrunk below a readable size.
- **Scripture source:** the first passage in the Scripture list (top of the list, however it was added). Only that passage's sentences feed the thumbnail and slate, nothing after. If the study has more passages, the rest are ignored for the slate. No merging of references.
- **Program "Today's Verse":** left alone. It already updates when the user ticks Scripture Reading in the Order of Worship.
- **Date:** the recording date.
- **Pastor name:** a typed field on the slate (not from the profile).
- **Image:** chosen per slate, using the Thumbnail page's photo picker/layouts.
- **Go live:** no intro on Go live.
- **Auto-Split:** left out. One file.
- **File name:** automatic, from the first passage reference, the pastor name and the recording date, e.g. `John 3-16 - Pastor Name - 2026-12-27.mp4`.
- **Poster:** saved as a JPEG next to the recording, same base name.

Items above supersede the earlier Auto-Split, Go-live and file-name notes in this document.

## What I found when reading the code

- **Intro slates do not exist yet** in this repo or any branch (no "Editorial Broadcast", "Cinema Letterbox", "Kinetic Split", "Glass Lower-Glow", no intro/slate code). The "canvas intro-slate" work the request refers to must be built here, not merged. If that code lives somewhere else, tell me where and I will port it instead.
- **MP4-first format negotiation already exists** for recording (`pickFormat` in `app/src/lib/recorder/media.ts`, MP4 listed first, WebM fallback, extension taken from the chosen format).
- **Live (relay) uses WebM only** (`LIVE_TYPES` in `app/src/lib/recorder/live.ts`). The relay expects that.
- **Recording is always one file.** There is no Auto-Split, no markers, no script export.
- **A write queue exists only for the direct save sink** (`openSink` in `media.ts`). The download fallback keeps chunks in memory.
- **OBS isolation:** `#lowerthird` and `#lowerthird:<code>` are served by `app/src/pages/LowerThirdOverlay.tsx` (its own route in `App.tsx`). It does not use the Recorder compositor, so it is safe as long as nothing in Recorder changes what that route draws.
- **Compositor:** the draw loop is one `useEffect` in `app/src/pages/Recorder.tsx` (around lines 369–412), running in a worker ticker (`startTicker`), drawing camera, then hold cards (`drawHoldCard`, `BurgundyWelcome`), then the lower third (`LowerThird.draw`). The state it reads is the refs `cardRef`, `live`, `lookRef`, `lowerOnRef`.
- **Existing state that must stay as it is:** `hidden` (LT ON switch, key H), `videoCard` / `cardRef` (Logo / Welcome / 2026 Welcome card), `customOn` / `ltPick` (Quick Presets), `caption` ("On screen now"), telemetry (`camFps`, `drawFps`, `mode`), `rec`, `liveState`.

## 1. Problem and user

The operator (church team, on the Recorder/Live page) starts a service recording or a Facebook Live stream. They need: an intro card before the service starts (title, speaker, date), a way to check the picture without recording, and cleaner files that are easy to find and use.

## 2. Behaviour (every state)

**Intro slate** (new): the operator picks one of 4 styles, title and subtitle, Intro seconds (`Intro Sec`), Fade seconds (`Fade Sec`), optional image or video, and an optional audio-ducking toggle. Pressing "Start intro" plays the slate on the canvas for Intro Sec (fade in/out), with a bottom progress bar, then the normal picture (camera + lower third) takes over.
- Empty: no title → slate shows the style with the church name only.
- Loading media: slate falls back to the plain style until the image/video loads.
- Video media that fails to load: falls back to the plain style, with a message.
- Very long title: wraps to a fixed number of lines, then is cut with an ellipsis in the slate only (never in the lower third).
- Signed out / no permission: no change (the Recorder already works without sign-in except Live).
- Offline: intro is local; nothing to fetch except optional media already loaded.

**Preview Slate / Stop Preview** (new): a button outside the OBS feed. While it is on, the canvas shows the slate; lower thirds are hidden in the preview. Pressing Start recording or Go live cancels it automatically.

**Overlay state machine** (new, one place): `'none' | 'preview-slate' | 'record-intro' | 'live'`.
- `none`: normal picture. `preview-slate`: preview only, not recorded. `record-intro`: recording (or intro before recording). `live`: Go live.
- SHOWING NOW (video cards), LT ON (`hidden`) and intro slates are checked through this one function, so they cannot collide. Existing booleans stay and keep their meaning; the state machine only decides what the draw loop draws over the camera.

**Audio ducking** (new, optional toggle, default **off**): during an intro slate, mic level is lowered (GainNode) and restored after the intro. Off = the current track is added to the stream untouched (exactly as now).

**Recorder upgrades** (additive):
- Auto-Split: default **Off (single file)**. When on, a new file part is started every N minutes (N chosen by the operator). Each part has its own sink and name (`… part 2`).
- Serialized write queue: the queue is added to the download fallback too, so chunk order is kept in both paths.
- Poster thumbnail: captured once from the canvas at the moment the intro ends, saved as a JPEG next to the recording.
- Markers / script: "Add marker" button and automatic markers when the lower third text changes. On Stop, a JSON file (`<name>.markers.json`) is saved with timestamps (seconds from start), title, subtitle, and the marker kind.

## 3. Screens

- **Intro slates:** samples first (see step 0 below). One artifact with the 4 styles at 16:9 and 9:16, light and dark UI, approved before any code.
- **Recorder control panel:** new "Intro" section (style picker, title, subtitle, Intro Sec, Fade Sec, media picker, duck toggle, Start intro, Preview Slate / Stop Preview). New "Auto-Split" control in the recording settings (default Off). New "Add marker" button in the recording bar.
- **Phone layout:** the same controls go into the existing phone sections (no new pages).

## 4. Data

- Browser keys (added to `KEYS` in `app/src/lib/accountData.ts`): `recorderIntro` (style, title, subtitle, timings, duck toggle, split minutes). Intro media is not stored (it is picked each time).
- No Supabase tables and no SQL migration.

## 5. Code map

| File | Change |
|---|---|
| `app/src/lib/recorder/intro.ts` (new) | The 4 slate drawers, slate timing and scaling (16:9, 9:16), media loading and fallback. Pure functions, unit-tested. |
| `app/src/lib/recorder/overlayState.ts` (new) | The state machine and the pure function that says what to draw. Unit-tested. |
| `app/src/lib/recorder/audioDuck.ts` (new) | GainNode routing for the duck toggle. Off = pass-through. |
| `app/src/lib/recorder/markers.ts` (new) | Marker list and JSON export. Unit-tested. |
| `app/src/lib/recorder/media.ts` | Write queue in the download fallback; Auto-Split part naming. `pickFormat` unchanged. |
| `app/src/lib/recorder/setup.ts` | Persist the intro settings (through `writeSetup`). |
| `app/src/lib/accountData.ts` | Add `recorderIntro` to `KEYS`. |
| `app/src/pages/Recorder.tsx` | Draw loop: one call to the state machine before the existing branches. New Intro section, Preview Slate button, Auto-Split control, Add marker button. Start/Go live cancel preview. Existing branches for cards and the lower third are not changed. |
| `app/src/lib/recorder/live.ts` | Only the duck hook (audio tracks passed in). WebM stays. |
| `app/src/index.css` | New `rc-intro-*` classes using existing colour tokens only. |
| `app/e2e/recorder-*.spec.ts` | New specs for intro, preview, split off by default, marker export. |

**Left alone:** `LowerThirdOverlay.tsx`, `lowerThird.ts` and all `lower*.ts` styles, `holdCards.ts`, `follow.ts`, `relay/` server, `pickFormat` order, the Lower third switch and presets, telemetry code, Windows setup download, Facebook relay UI.

## 6. Defaults

- Existing setups: no intro, preview off, Auto-Split off, duck off, no markers unless pressed. Output is identical to today (checked by test: with defaults, the canvas output for a frame equals the current draw).

## 7. Risks and checks

- **Recording/Live output changes:** test that with all new options off, the draw path produces the same calls as now (unit test on the state machine, plus a browser check of the canvas).
- **OBS lower third:** the `#lowerthird:SNS6D2KN` page is checked in the browser: transparent background, only the lower third, no slate ever.
- **Audio:** the duck path is only used when the toggle is on; checked by a test that the default path adds the original track.
- **Live WebM:** unchanged; checked that the relay handshake still works.
- **Phone layout:** measured with `getBoundingClientRect` (camera, header buttons, bottom bar, open panel) per CLAUDE.md.
- **Recording files:** a short recording is written, the file is read back (size > 0, extension matches the chosen MIME), and the marker JSON is valid.

## 8. Tests

- Unit (vitest): `intro.test.ts` (timings, fade, scaling 16:9/9:16, text fallback), `overlayState.test.ts` (every state, collisions: SHOWING NOW vs intro vs LT ON), `markers.test.ts`, `media.test.ts` (queue order, split naming).
- E2E (Playwright, desktop and phone): Intro start/stop, Preview Slate hides lower third and auto-cancels on Start recording, Auto-Split default Off, markers export.
- Browser checks: desktop and phone, light and dark; OBS lower-third page.
- Existing specs must keep passing: `recorder-phone.spec.ts`, `recorder-bubble.spec.ts`, and the vitest files for lower third and follow.

## 9. Rollout and undo

Stages (each ends with a working app and passing checks):
0. Samples: artifact with the 4 slates for approval. Nothing in the app changes.
1. Overlay state machine + pure draw decision (no visible change; tests).
2. Intro slates and Preview Slate (new controls, default off).
3. Audio ducking (toggle, default off).
4. Recorder upgrades: queue, Auto-Split (default off), poster, markers and JSON export.
5. Full checks and report.

Undo: each stage is a separate commit (commit only when you ask). To switch off, leave the Intro section unused: the defaults are no-op. A revert of the stage commit removes it.

What you must run: nothing in Supabase. Nothing to deploy beyond the normal Vercel build from `main` (after you ask to push).

## 10. Out of scope

- Changing WebM to MP4 for Live (the relay expects WebM).
- Any change to the OBS lower-third page, the relay server, the Supabase tables, or the lower-third styles.
- Video recording of the intro media itself (media is only played in the slate).
- Translation of the new labels (the Recorder is the team app, English only).

## Reference prototype (`/Users/TomAdmin/Downloads/gemini-code-1798085594477.html`)

A standalone HTML prototype ("Canvas Recorder Pro") with the 4 slates, preview, lower third, markers and Auto-Split. Its ideas that the plan keeps: the 4 slate styles, Intro Sec / Fade Sec with a bottom progress bar, a poster frame captured after the intro, mic ducking through a GainNode, MP4-first MIME list, and a timestamped markers + script JSON export. Changes I made to the plan after reading it:

- **Not copied as is.** It uses its own dark colours (not the app's tokens in `index.css`), a fixed 30 fps, and a page-level layout. These are replaced by the app's tokens, the Recorder's `fps` setting and the existing Recorder layout.
- **Mic is only rerouted when ducking is on.** The prototype always sends mic audio through its own GainNode. The plan keeps the existing track pass-through when ducking is off, so the mic routing stays as it is.
- **Duck default: off** (the prototype has it on). Your request says "optional", so I kept it off. Say if you want it on.
- **Auto-Split is not a timer-driven save picker.** In the prototype, each split opens a new save dialog from a timer. Browsers only allow a save dialog from a user click, so a timed split would fail in Chrome/Edge. The plan needs a different approach: split into the same folder through a chosen folder handle, or keep one file and only split on Stop/Start. **This needs your decision (question 4 below).**
- **Preview hides lower thirds** (the prototype shows the lower third after the preview; your request says it must be hidden during preview). Plan keeps your rule.
- **Intro is driven by the state machine**, not by the prototype's `isRecording` timing, so it cannot draw over SHOWING NOW or LT ON incorrectly.
- **Poster and markers:** the prototype keeps the poster in the page only. The plan still asks where it should go (question 3).
- **Codec:** the prototype's first MP4 string is baseline (`avc1.42E01E`); the app's existing list uses High profile (`avc1.640028`). The plan keeps the app's list.

## Questions for you before I build

4. **Auto-Split (decision needed):** (a) keep it as a single file only and leave Auto-Split out for now, (b) split on Start/Stop only, or (c) split into numbered files, with you picking a folder once at Start (the folder dialog runs from your click, so timed splits work)? I recommend (c) if you want splitting at all.

1. **Where is the "canvas intro-slate" code?** I did not find it in this repo or any branch. Should I build the slates here from scratch (the names in the request)?
2. **Live too?** Should the intro slate also go out on Go live, or only into the recording?
3. **Poster thumbnail:** save it as a second file next to the recording (asks for a second save location in Chrome/Edge, or downloads it), or skip the poster?
4. **Auto-Split:** keep as an option (default Off) as described, or leave it out for now?
5. **Samples:** OK to publish the 4-slate sample artifact for approval (stage 0) before any code change?

---

## Status (written after stage 4)

Stages 0–4 are built. Stage 5 (final checks and report) is still open.

**Stage 0: samples.** Approved: the four emerald styles (Editorial Broadcast, Cinema Letterbox, Kinetic Split, Glass Lower-Glow), full and simple. Sample page: https://claude.ai/artifact/Q72gjx71tjK71CzpPZhGy5

**Stage 1: overlay state machine.** `app/src/lib/recorder/overlayState.ts` and tests. Picture unchanged.

**Stage 2: slates and Preview Slate.**
- `intro.ts`: first passage from the Scripture list, text fitting with "…", timing, date, settings.
- `intro-draw.ts`: draws the four styles.
- `components/SlateChoices.tsx`: the style picker (four small pictures, drawn by the same code).
- `Recorder.tsx`: the Intro card (Pastor or Standard; Record asks which one, or none; style, pastor, Intro seconds, Fade seconds, Preview Slate). The draw loop uses `overlayState`. Preview hides the lower third, and stops when recording or Go live starts.
- File name: `<reference> - <pastor> - <yyyy-mm-dd>.<ext>` when a passage is on the Scripture list; otherwise the old name.

**Stage 3: ducking.**
- `audioDuck.ts`: a GainNode on the microphone, only when the Duck option is on and an intro is set to play. Level 12%, short fade.
- With the option off, the microphone tracks go into the recording unchanged. Live is never ducked.

**Stage 4: markers and poster.**
- `markers.ts`: manual markers (the Add marker button, which shows a count) and caption markers (each change of the lower third's text while the picture shows). Stop saves `<name>.markers.json`.
- Poster: a JPEG taken a moment after the intro ends, saved on Stop as `<name>.jpg`. Only when the intro is on.
- Write queue: not added. The save-to-disk path already writes in order, and the download fallback pushes chunks in order.

**Tests (at this point):**
- Recorder unit tests: 108 pass.
- Recorder e2e: 28 pass, 2 fail. The failures are in `recorder-setup.spec.ts` ("custom lower third text is still there after leaving and coming back"), on desktop and phone. They fail on the original code too.
- `tsc -b`: 31 errors, all in files not touched by this work.

**Not yet checked:**
- Light mode, desktop and phone.
- A real recording with the intro, ducking, markers and poster, including whether Chrome asks permission for several downloads.
- A listen test of the ducking.
- The Recorder.tsx change made outside this session (spacing only, apparently).

**Stage 5 (open):** fix or record the two pre-existing e2e failures, check light mode, check a real recording, then the report and the commit (only when asked).
