# Sunday agent: full plan

**Status:** built on 29 December 2026, not yet tried on the church PC. The user chose to skip the separate projector
test and the sample page and build everything at once, so the projector step is still unproven on real monitors.

## Changed while building
- **One screen (30 December 2026, after the user's first test):** the screen window now also opens with no projector, behind
  the Presenter, because the lower third follows it. It moves to the projector when one is connected. Settings shows when
  the page opens next, because the test failed on a day that was not chosen.
- **Selected program (30 December 2026, asked for by the user):** with no program dated today, the agent uses the one open on
  this computer's Program page and shows its date as a warning. Once today's program exists it takes over, only on the first
  slide. A service started by hand on the Program page keeps its own program.
- **Program date box:** the Program page's bar has the date too; a date another program has is refused, with a way to open it.
- **Day picker (added 30 December 2026 at the user's request):** any days of the week, Sunday at first, kept in `sunday.json`.
  Changing to a time still to come opens the page again that day. Opening the page afresh starts a service that was ended
  earlier the same day; reloading it does not.
- **Windows:** a page can't bring itself back in front of a window it opened. The Presenter opens over the Live page's
  camera preview instead, so the checks and Record stay visible.
- **Service** is a check of its own, for "running on another computer" and failed starts.
- **Late start:** the helper opens the page up to 4 hours after the set time, not later in the day.
- **Ollama** gets 60 seconds, not 20, because loading the model takes most of that.
- **The slate** is kept where the slate choice already was (`recorderIntro`), so there is one setting, not two.
- **Windows setup** has a third file, `sunday-setup.ps1`, which the two `.bat` files run.

## Problem and user
One person runs the church PC on Sunday. Today they open the app, start the service, drag or fill the projector screen,
check the camera and sound, press Record, pick a slate and pick a save place. They want to press **Record** and nothing else.

**Success:** on a normal Sunday they sign in to Windows, wait, and press Record once.
**Failure, even if it works:** it shows the wrong service, covers the projector with the wrong window, records without
sound and says nothing, or interrupts a service that is already running.

## Decided by the user
- The agent prepares everything. The person presses Record.
- As automatic as possible.
- The presentation goes to the projector's monitor, full screen, by itself.
- Runs on a Windows PC with local Ollama. Tested on a Mac first.

## Approaches
- **A. One button in the app.** Same on Mac and PC, nothing to install, but the person opens the page and presses it.
- **B. The helper opens the page and the page prepares itself (picked).** Needs a one-time setup on the PC.
- **C. Ollama clicks through the browser.** Flexible, but slow, can click the wrong thing, and uses memory the
  recording needs.

B contains A: the same steps run from a **Get ready** button, so a failed automatic start still has a way through.

## Behaviour
### One-time setup on the PC
1. Run `Install-Sunday.bat` from the helper's folder and accept the Windows administrator question. It:
   - starts the helper when this person signs in to Windows;
   - gives **only the church app's address** three Chrome permissions: open its windows, place them on another monitor,
     and go full screen without a click.
2. In Chrome: sign in as a church admin, allow the camera, microphone and helper connection, and choose the camera and sound.
3. On the Live page, Settings > Sunday agent: turn on **Get this computer ready on Sundays**, set the time (07:30 at
   first), choose the recordings folder and the slate. When Chrome asks about the folder, choose **Allow on every visit**.
4. Windows display setting: **Extend**, not Duplicate.

`Remove-Sunday.bat` undoes step 1.

### Each Sunday
1. The PC is on and signed in. From the set time, once a day, the helper opens the Live page in Chrome. If the PC is
   turned on later, it opens at sign-in.
2. The page finds the church's program **dated today** and builds its slides.
3. It starts the service, as Start service does now. The church team sees it as running from this moment.
4. The screen window opens on the projector, full screen, on the first slide. The Presenter view opens in its own
   window on the main monitor, over the camera preview. The checks and Record stay visible.
5. It checks everything below and keeps checking until Record is pressed.
6. **Record** starts at once with the saved slate, into the saved folder, named as now. No questions.

Moving through the slides stays as it is now: the Presenter view or the phone remote. Stop is still a press.

### The checks
| Check | Ready when | What the agent does by itself | What it says when it can't |
|---|---|---|---|
| Signed in | An admin of the church | Continues after sign-in | Sign in as a church admin. |
| Program | One is dated today | Looks again every 30 s | No program for today. Make one on the Program page. |
| Slides | No missing words | Rebuilds after a change (see below) | Names the song or reading that is missing. |
| Projector | Screen window answers, on the other monitor, full screen | Waits for the monitor, then moves and fills it | Turn on the projector, or: click the projector screen once. |
| Camera | Picture arriving at the chosen size and speed | Tries again every 5 s | Check the camera cable. |
| Sound | Level heard in the last 10 s | Keeps listening | No sound yet. Check the mixer. |
| Lower third | Following today's service | Reconnects | Waiting for the screen window. |
| Save folder | Permission is held | Nothing | Record will ask where to save. |

- A quiet room before the service is normal, so silence is a warning, not a failure.
- The agent never switches to another camera or microphone by itself. A saved camera that is missing is reported. (Today
  the page falls back to the default camera without saying so; with the agent on, it says so.)
- **Record is never blocked by a warning.** Only a camera that can't open disables it, as now.

### Other states
- **No projector connected:** the screen window opens on the main monitor, behind the Presenter, and moves when the monitor appears.
- **Three or more monitors:** the first time, the agent asks which one is the projector and remembers it.
- **Projector unplugged and back:** the window is moved and filled again, on the same slide.
- **Full screen refused:** the window fills the monitor's work area, and the first click on it goes full screen instead
  of moving to the next slide.
- **Service already running for today on this computer** (page reloaded, helper restarted): it is reused. Slides and
  position are not reset.
- **Running for today from another computer:** the agent does not take over. It says so and offers **Start here instead**.
- **A service left running from an earlier date:** replaced by today's.
- **Program changed after the start:** slides are rebuilt only while the screen is on the first slide and nothing is
  recording. After that it shows a note and changes nothing.
- **Offline:** says so, keeps trying, and camera, sound and Record still work.
- **Phone, or a computer without the switch on:** nothing starts by itself.
- **While recording or live:** the agent stops. It opens, moves and changes nothing, except refilling the projector
  if its monitor was unplugged.

### Ollama
When the checks settle or change, the helper asks Ollama for one or two plain sentences, such as "Everything is ready
except the sound. Check the mixer." They sit above the list.
- It gets check names and results only. No names, prayers or birthdays.
- It never decides or presses anything, and never changes a mark.
- A summary that leaves out a failed check is not shown.
- It stops, and leaves memory, when recording or live starts (the writer already does this).
- Closed, slow (over 60 s) or missing: the list shows without it.

## Screens
All on the Live page (`#live` and `/live/`). The user skipped the sample.

```
Sunday 3 January                                   1 thing to check
Everything is ready except the sound. Check the mixer.
  ✓ Program       Sunday Service, 14 items
  ✓ Slides        86 slides
  ✓ Projector     Full screen on HDMI 2
  ✓ Camera        1080p, 30 fps
  ! Sound         No sound yet. Check the mixer.
  ✓ Lower third   Following the service
  ✓ Save folder   Sunday recordings
```

- **Readiness panel:** opens during preparation, then folds to one line. Hidden while recording.
- **Get ready:** a button on the Live page, for a day or computer the automatic start didn't cover.
- **Settings > Sunday agent:** the switch, time, recordings folder, slate and projector monitor.
- The Record button keeps its place and look.

## Data
- No database change and no SQL. It uses `programs` and `live_sessions` with their present rules.
- Browser, for this computer and not for an account, so **not** in `KEYS`:
  - `sundayAgent` (localStorage): switch, slate, projector monitor.
  - `sunday-agent` (IndexedDB): the recordings folder. Browsers can only keep a folder there.
- Helper: `sunday.json` beside `stream-config.json`: switch, time, church app address, last day opened.

## Code map
**New**
- `app/src/lib/startService.ts`: the start steps, moved out of `Program.tsx` so the Program page and the agent share one version.
- `app/src/lib/sunday/checks.ts`: turns the state into the check list. Pure, unit tested.
- `app/src/lib/sunday/useSundayAgent.ts`: runs the steps and retries.
- `app/src/lib/sunday/folder.ts`: keeps the folder and opens the recording file in it.
- `app/src/components/SundayPanel.tsx`: the panel and the settings group.
- `relay/sunday.mjs`, `relay/sunday-rules.mjs`: when to open, opening Chrome (Windows and Mac), the summary and its rules.
- `app/src/lib/sunday/prefs.ts`, `helper.ts`; `app/src/lib/projectorScreen.ts`: which monitor, and filling it.
- `relay/windows/kit/Install-Sunday.bat`, `Remove-Sunday.bat`, `sunday-setup.ps1`.

**Changed**
- `pages/Program.tsx`: `startService` calls the shared version. Same button, same behaviour.
- `pages/Projector.tsx`: `moveToOtherScreen` reports what happened and accepts a chosen monitor; the screen window fills
  itself when the agent opened it and reports its monitor and full-screen state.
- `pages/Recorder.tsx`: the panel, Get ready, and Record without questions when the agent is on.
- `lib/recorder/media.ts`: `openSink` accepts a folder.
- `relay/server.mjs`: `/sunday` routes, with the same origin and admin checks as `/posts`.
- `app/public/downloads/ChurchLive-Windows-Setup.zip`, the Windows guide, `CLAUDE.md`.

**Left alone:** slide layout, lower third drawing, sound handling, going live, Facebook posting, the phone remote.

## Defaults
The switch is off. Until someone turns it on, Record still asks for a slate and a save place, and Start service works as
it does now. The one new thing everyone sees on the Live page is the Get ready button.

## Risks
| Risk | Check |
|---|---|
| Full screen without a click fails on this PC | Tried first, in stage 1, on the real PC and projector. The one-click fallback covers it. |
| Chrome's policy needs a different setup on the Mac | Stage 1 finds out. If it can't be set there, the Mac tests the one-click fallback and the PC tests the automatic path. |
| "Managed by your organization" appears in Chrome | Expected from the three permissions. The guide says so. |
| Moving `startService` breaks the Program page | Existing specs, plus a new one that compares both starts. |
| A window covering the Live page freezes the camera picture | Record for 10 minutes with the Presenter view over it. If it freezes, the windows are placed side by side. |
| A reading added on another computer is missing (recent readings live in each browser) | The Slides check names it. |
| Chrome forgets the folder permission | Record falls back to the save window. |
| Slides change in front of people | Rebuild only on the first slide and never while recording. Unit tested. |

## Tests
- **Unit:** every check and state above; when the helper opens (day, time, once a day, late start, clock change);
  summary rules; service reuse and takeover.
- **e2e, desktop and phone:** automatic start with the switch on; nothing with it off; no program; missing song; second
  monitor present, absent, added later (stubbed); Record with the saved folder and slate; fallback when permission is
  gone; reload during a service; service on another computer.
- **Browser checks:** panel and settings at desktop and phone width, light and dark, no sideways scroll, controls on screen.
- **By hand, needed because the test browser can't show them:** two real monitors on the Mac; then the church PC,
  projector, capture card and mixer; one full rehearsal of at least an hour, played back to the end.

## Build order
As approved. Stages 1 and 2 were then skipped by the user; stages 3 to 6 are built; stage 7 is left.

Each stage ends with a working app and its checks passed.
1. **Prove the projector step.** A throwaway page, on the Mac and the church PC: open, move, fill, unplug, replug. If it
   can't work, this plan changes before anything else is built.
2. **Sample page** of the panel and settings, for approval.
3. **Get ready button:** shared start, projector, checks and panel. Fully usable on the Mac.
4. **Record without questions:** folder and slate.
5. **Automatic opening:** helper, Windows setup and zip.
6. **Ollama summary.**
7. **Rehearsal on the church PC**, before a real Sunday.

**The user must:** run stage 1 and the rehearsal at the PC, do the one-time setup, and sign in.
**To switch it off:** the switch in Settings. `Remove-Sunday.bat` removes the start-up and Chrome permissions.

## Out of scope
- Moving slides by listening to the service.
- Starting or stopping the recording by itself, and going live on Facebook.
- Turning on the PC, projector or mixer, and signing in to Windows or the app.
- Making or fixing the program.
- Checking free disk space.
- Edge and other browsers: automatic opening uses Chrome.

## My calls, for the user to correct
- Sunday is the only day chosen at first. A day that is not chosen uses Get ready.
- 07:30 as the first time.
- The first slide shows on the projector from the moment it is ready.
- Record uses one saved slate every week.

## Sources
- Full screen without a click, Chrome 124 and later on Windows and Mac:
  https://chromeenterprise.google/policies/automatic-fullscreen-allowed-for-urls/
- Placing windows on another monitor without a prompt:
  https://chromeenterprise.google/policies/window-management-allowed-for-urls/
- Keeping folder permission, Chrome 122 and later:
  https://developer.chrome.com/blog/persistent-permissions-for-the-file-system-access-api
