# Church Tools: working rules

App: React + TypeScript + Vite in `app/`, Supabase backend, deployed to Vercel from the `main` branch of this repo.

## Replies
- Keep replies brief. Answer the question first, then only what the user needs to act on. Use short lists, not long recaps, and do not repeat earlier status.

## Git
- Commit only when the user asks. Push only when the user asks.
- Never commit `readings-*.txt` (the user's own files) or `supabase-config.js` (private).
- Commit messages end with the `Co-Authored-By` line used in the session.

## Database
- Never run SQL against the database. Write the migration as a file in `supabase/` and tell the user to run it in the Supabase SQL editor.
- Never sign in for the user or enter passwords. Ask the user to sign in.

## Feature process (plan the whole feature first, then build in stages)
Every new feature or layout change is planned from start to finish before any app code changes. The build is then cut into stages from that plan, never the other way round.

1. **Read first.** Read the pages and functions the feature touches. Note what they do today, and check how the app already stores similar data (browser storage, Supabase tables, uploads) so the plan follows the existing pattern.
2. **Write the full plan** as one document, and ask the user to approve the whole plan once. It covers:
   - **Problem and user:** who uses it, on which page, at what moment.
   - **Behaviour:** what the user sees and does, step by step, and each state: empty, loading, error, offline, signed out, no permission, very long content.
   - **Screens:** each affected page or control. Any visible change gets a sample first, which uses the same CSS and markup the build will use.
   - **Data:** where it is stored, who can read and write it (`supabase/` migration file with RLS, which the user runs), and any browser key (add to the `KEYS` list in `lib/accountData.ts`).
   - **Code map:** every file and function that changes, and what is left alone.
   - **Defaults:** how existing songs, decks and programs look until someone uses the feature.
   - **Risks:** what could break on the current pages, and how each risk is checked.
   - **Tests:** unit tests, e2e specs, and browser checks at phone and desktop, light and dark.
   - **Rollout and undo:** the order of steps, what the user must run, and how to switch it off.
   - **Out of scope:** listed by name, so nothing is added quietly.
3. **Build in stages from the approved plan.** Each stage ends in a working app with its checks passed. Do not add buttons, pages or layout changes that the plan does not list. If the plan turns out wrong, stop and update the plan before going on.
4. **Verify each stage** (see "Verification before saying a change is done").
5. **Report at the end:** what changed (files), what was tested, what was not tested, and what the user must still run or check.

Example: "photo background for Lyric slides" would plan the photo setting per deck (default none), its storage (upload path chosen after checking the existing upload code), the single function that draws the slide (`renderStage`), the Slide Appearance control, the preview, thumbnails, projector and PowerPoint export, the text-fit rules left unchanged, and the tests and screenshots. Only after approval would it be built, in stages.

Commit and push only when the user asks, even after the plan is approved.

## Design rules
- Show a sample page first when the user asks for a design change. Publish samples as artifacts. The sample must match the build exactly.
- Navbar (`components/NavBar.tsx`, classes `tn-*`): two rows. Top (sticky): Church Tools, church switcher, Apps (Nau Mpro, Nau Brah Ndu Ngơi), notification bell, light/dark, account menu (or Sign in). Below: every page as a tab (Pastor first, only for members marked Pastor; Hymn/Nau Mpro, Readings, Scripture, Presentation Builder, Presentations, Program, Service Slides, Projector | Thumbnail, Prayer, Notes, Team), wrapping instead of scrolling. Phones: one row and a menu sheet. Approved sample: `bible-pwa/sample/navbar.html`. The navbar sits full width above each page, and every page uses the same width (max 1280px, same side margins), except Lyric, Readings and Scripture, which use the full window width (16px side margins).
- Light mode is the default. Use the colour tokens in `index.css`. Don't hard-code colours in UI components. Dark mode must still work.
- The brochure PDF is set in serif throughout, with burgundy only for headings and small accents. The PDF and the on-screen program use the same type scale.
- Capitalise names in the program (each word starts with a capital).

## Lyric slide rules (Lyric page: preview, thumbnails, projector and PowerPoint all follow them)
- 16:9 slide, scaled proportionally on every device. Padding is 3% of the slide width on every side (`SLIDE_PAD_PCT` in `slides.ts`, `SLIDE_PAD` in CSS), the same on every page (Scripture and Readings too), plus a 24 pt band at the bottom for the section label.
- Font is a fixed 70 pt (a manual size, if chosen, is also fixed). Left-aligned. Never shrink the font to fit.
- The lines of a verse flow together as one paragraph. Words wrap naturally across the full width. Never add a line break when the next word fits. Breaks stay only between verses and sections, which each get their own slides.
- Return: a Return someone types starts a new line on the same slide (Lyric, Readings and Scripture passages); an empty line starts a new slide. Pasted, fetched and older saved line breaks still flow. A typed line starts with an invisible mark (U+FEFF) in the stored text; the text boxes show `cleanLines(text)` and every edit goes through `LineKeeper` (`lib/hardLines.ts`), so never set edited text directly. List items still flow.
- Keep lines (button beside Break+ on Lyric, Readings and Scripture passages; phones: the … menu): gives every line in the box the same mark, for older and pasted text (`keepAll`, `keptState`, `LineKeeper.toggle` in `lib/hardLines.ts`). Pressing it again puts the lines back. Nothing changes until it is pressed.
- Split verses (button beside Break+ on Lyric; phones: the … menu): labels the verses and the chorus of a pasted song, and when the song and its English are both pasted, puts the English under each part on the same slide (each English part starts with the typed-line mark; the size is the biggest, down to 36 pt, at which each part fits, set as a manual size). Fixed rules in `lib/songParts.ts`, no AI and no translation: on 13 tries with hymn-book songs the local model (qwen3.5:4b) never found the verses, while the rules label 328 of 330 hymns. It adds labels and line breaks only, asks when it can't tell, and has Undo. Tests: `lib/songParts.test.ts`, `e2e/split-verses.spec.ts`.
- Song numbers, for new songs only: 1 to 999 are for the hymn book (songs with no owner and no church), so a church's new songs start at 1000. A new song saved without a number gets the next free one; a number already used is refused with the next free one offered (`lib/songNumber.ts`, checked in `saveCurrent`). Songs already saved, and copies of them, are never checked. The rule is in the app, not the database.
- Body text is a block centred in the padded area (both ways). It grows up and down as lines are added, so a short verse sits in the middle and a full one fills the height. Rows are split evenly across slides (`splitRows`), so no slide is left with a short tail; a break moves to the end of a lyric line when one is close to the even point.
- A title, number or heading on its own (`titleOnly`) is centred both ways.
- If the next row would pass the bottom of the padded area, continue on a new slide at the same size and padding. Break at the end of a lyric line when one is available, otherwise at a word boundary. Never split a word, clip text or leave text out.
- The last slide of a verse never holds a single row (at least two).
- Line spacing is 1.15 (fits every Vietnamese mark in Arial and Times New Roman). Verdana is 1.22, Georgia and Calibri 1.3, because their tallest accent plus deepest descender is taller.
- The section label (V1, C) is 16 pt and sits in the label band, 10 px from the right and bottom edges, never over the lyrics.
- "Fit verses on one slide" (in Slide Appearance) picks the biggest size, down to 36 pt, at which every verse of the song fits on one slide. It sets a manual size.
- Keep every word, accent and diacritic. Keep the existing colours and theme.
- Tests: `app/src/lib/slides.test.ts` (run `npx vitest run`) covers word and accent preservation, fixed size, flowing paragraphs, top start, filling the height, tail rule, wide words and the fit size.
- Code: `lyricSlides` in `app/src/lib/slides.ts` (used by `buildDeck` with `fill`), the preview and thumbnails in `pages/LyricsV2.tsx`, the projector in `pages/Projector.tsx` (`align` and `top` on a slide), and the PowerPoint export in `downloadPptx`.

## Slide fill rule (Scripture, Readings and Lyric slides: preview, thumbnails, projector)
- Body text is a block centred in the area, with 3% of the width on the left, right and top. A row that would not fit goes to the next slide; rows are split evenly.
- The bottom limit is 3% of the width above the bottom edge, or above the band for the reference (Scripture, 60 pt) or the section label (Lyric, 24 pt).
- Code: `layoutPassage` and `lyricSlides` in `app/src/lib/slides.ts` (`SCRIPTURE_BOX_H`, `READING_BOX_H`, `LYRIC_BOX_H`), `SCRIPTURE_PAD_BOTTOM` and `LYRIC_PAD_CSS` for the CSS padding.

## Verification before saying a change is done
- Check UI changes in the browser at desktop and phone width. Check the active, hover and selected states.
- For the program PDF, generate it and read the file back. Check that content fits on the two pages.
- Run `npx tsc -b` from `app/` before reporting that code compiles.
- Say clearly what was not tested.

## Testing (required before a change is reported as done)
- From `app/`: `npx tsc -b` and `npx vitest run` must pass with no failures.
- Run the Playwright e2e specs for every page the change touches, on both the `desktop` and `phone` projects (`npx playwright test`). Add an e2e spec for each new control or behaviour. If a spec fails, fix the cause; do not skip or delete the spec.
- Phone layout changes (below 860px) are measured, not only looked at: report the top and bottom of the camera, the header buttons, the bottom bar and any open panel with `getBoundingClientRect`. Each control must be on screen (not under the camera, navbar or panel) and tappable.
- Check every tab, button and panel on phone and desktop: open, close, switch, and the active state. Check light and dark mode. Check that the page has no horizontal scroll and no page errors.
- Check the Recorder page's lower third at each style after any change to its text or position.
- If a browser test cannot run here (for example Playwright's bundled browser is missing), say so, and use the Chrome installed on the machine (`/usr/bin/google-chrome` with `--no-sandbox`) instead. Do not report the change as tested until the run is done.

## Code notes
- The PDF is built in `app/src/lib/programPdf.ts` with pdf-lib. Fonts live in `app/public/fonts`.
- The thumbnail engine is ported in `app/src/lib/thumbnail.ts`. It is untyped by design.
- Before editing a file, read it first. Make small, targeted edits.

## Project overview (for new sessions)
"The church app" means this project: a church presentation tool for Montagnard Bunong Alliance Church.

### Pages and routes (hash routes in `app/src/App.tsx`)
- `/` (no hash, or `#home`): Home page listing the apps (Nau Mpro, Nau Brah Ndu Ngơi, Church Tools). `pages/Home.tsx`. "Church Tools" in the navbar links here.
- `#lyrics-v2` (and `#lyrics:<songId>` from the Builder; unknown hashes): Lyric. Songs, slides, projector deck. `pages/LyricsV2.tsx`. The installed team app starts here.
- `#readings-v2`: Readings. `pages/ReadingsV2.tsx`
- `#program`: Service program editor and PDF. `pages/Program.tsx`, `lib/programPdf.ts`. The Order of Worship is edited in a table above the brochure (`components/OrderTable.tsx`), and the brochure shows it as it prints.
- `#scripture`: Scripture slides. `pages/Scripture.tsx`
- `#service`: Service presentation. Slides for the whole service, built live from the Program's order (it stores nothing of its own). With "Birthday slide" on in the Program (off by default), a Birthdays entry after Announcements lists the members born in the 7 days ending on the program's date (`lib/birthdays.ts`, `lib/useBirthdays.ts`). Only admins and pastors can read birthdays; they are never saved in the program, and the lower third shows the dates, not the names. Preview, Present (uses the projector view), Print. `pages/ServicePresentation.tsx`, `lib/servicePresentation.ts`
- `#builder`: Presentation Builder. `pages/Builder.tsx`
- `#presentations`: Saved presentations list. `pages/Presentations.tsx`
- `#projector`: Projector output. `pages/Projector.tsx`
- `#remote:<code>`: Phone remote, opened from the QR code in the presenter. Loads on its own (`RemoteApp.tsx`, chosen in `main.tsx`), without the team app. `#projector:remote:<code>` is the presenter on another computer. Both use `lib/useRemoteLink.ts` (tap, resend, fail, beat) and nothing is stored. The screen sends its full state when it changes or when a listener does not have it; otherwise a small beat. Styles: `.rm-*` in `index.css`; start button rules with `html body .ct-app .rm button`, or the app-wide button look cancels them. Tests without the live database: `e2e/remote-link.spec.ts` with `e2e/realtime-relay.ts`. The Live page's own channel is private once `supabase/live-channel-private.sql` is run (`joinLiveChannel` in `lib/liveService.ts`). `pages/Remote.tsx`, `pages/RemotePresenter.tsx`
- `#notes`: Notes. `pages/Notes.tsx`
- `#team`: Team. Churches, roles (admin, editor) per church, join codes, invites, new churches accepted by a site admin (`app_admins`). `pages/Team.tsx`, `lib/church.ts`, `supabase/churches.sql`. Stage 2: songs, readings and reading categories have a `church_id` (`supabase/churches-songs-readings.sql`); the church's team edits them (`canEdit` in `lib/church.ts`, `can_edit_row` in SQL), reading stays public, the hymn book (no owner) is shared. Stage 3: presentations, scripture studies and saved people have a `church_id` (`supabase/churches-team-work.sql`), readable and editable by the church team; saved people are no longer public. Programs are shared: one per church per date in `programs` (`supabase/programs.sql`); the Program page's program bar (with the program's date, also on the brochure's cover; `components/ProgramBar.tsx`, `useSharedProgram` in `lib/programs.ts`) loads it into the local draft (which Service Slides reads) and saves 1.5 s after typing, with a notice when someone else changed it. Stage 4: published services have a `church_id` (`supabase/churches-services.sql`), one per church per date, published by the church's admins only. The Nau Mpro App has no sign-in: it asks once which church (`readerChurch` in `lib/publishedService.ts`; picked automatically when there is only one) and shows that church's service to anyone.
- `#members`: Members. The people of the church, for its admins (add, change, import, delete) and the members marked Pastor (look only); the tab shows only for them, and the database enforces it (`supabase/members.sql`, `can_view_members`). People are rows in `member_profiles`, with no link to sign-ins; `church_members` is the team that signs in. Birthday is text, `YYYY-MM-DD` or `--MM-DD` without a year. Photos are in the private bucket `member-photos` (signed links). CSV import matches columns, flags people already in the list and never drops a date it can't read. The Live page suggests member names for the custom title. `pages/Members.tsx`, `lib/members.ts`, `lib/membersCsv.ts`
- `/member/#<code>`: the member form behind a church's QR code (`app/member/index.html`, `src/member/`, `lib/memberSend.ts`; `supabase/member-form.sql`). No sign-in, English and Vietnamese, no service worker or manifest, and it does not load `index.css`. It sends through `send_member_info` (10 an hour per phone, 500 waiting per church) into `member_submissions`, which only the church's admins can read. The code opens the form and gives the church's name, nothing else. It has its own phone id: never use the prayer form's, or prayers could be tied to names. On the Members page (`lib/memberForm.ts`) admins turn the code on, print it, replace it or turn it off, and Review what was sent: nothing is in the list until an admin saves it, one person at a time, with possible matches from `findTwins`. Family members sent together are offered the same household. Tests: `e2e/member-form.spec.ts`, `lib/memberForm.test.ts`
- `#pastor`: Pastor page, only for members marked Pastor on the Team page (`church_members.is_pastor`, `supabase/pastors.sql`; set by admins; `usePastor` in `lib/pastor.ts`). Obsidian blue surfaces with gold actions (`--ps-*` tokens in index.css, light and dark), one calm column, and its own bottom menu (Pray, Prayed, My work, Sunday; approved sample: the "Pastor page" artifact). Pray: a Sunday card, then open requests no pastor has prayed for, with I prayed and an optional note the sender sees. Prayed: last 2 weeks, with Undo. Keep it minimal: no extra panels or stats. A pastor who is also admin keeps every other page. Pastors-only prayer requests go to the members marked Pastor, or to the admins when no one is (`has_pastor_access`). `pages/Pastor.tsx`
- `#thumbnail`: Sermon thumbnail maker. `pages/Thumbnail.tsx`, `lib/thumbnail.ts`
- `#prayer`: Prayer requests. `pages/Prayer.tsx`, `lib/prayer.ts`, `supabase/prayer-requests.sql`. Anyone sends one from the Nau Mpro App without signing in (the Prayer tab of the song list, or `/nau-mpro/?church=<id>#prayer` from the page's QR code; `reader/PrayerForm.tsx`) through `send_prayer_request` (5 an hour per phone, 40 an hour per church). The church's team reads them, picks who follows up and marks them answered; requests for "Only the pastors" are visible to the members marked Pastor (the admins when no one is). Admins delete. Pastors mark a request prayed and may add a note (`prayed_at`, `prayed_by`, `pastor_note`, `supabase/prayer-feedback.sql`; only `has_pastor_access`); the sender sees it in Nau Mpro under "My requests", found by the phone's random id (`my_prayer_requests`); the team can't read that id. New requests go to the bell (`prayer_request`), and open requests nobody follows up yet show as a count on the Prayer tab.
- `/live/`: NauBrah Live, the Live page as its own installable app (`app/live/index.html`, `src/live/main.tsx`, `public/live/`; listed under Apps). It is the same `pages/Recorder.tsx` as `#live`. Its navbar (`LIVE_APP` in `NavBar.tsx`) shows only the church switcher, light/dark, the account and Open full app; links to other pages open in the full app. Same name and icon for every church.
- `/nau-mpro/`: Nau Mpro App (the congregation's hymn book, no sign-in). `reader/Reader.tsx`, `reader/reader.css`. The song list has three tabs: Songs (search and language filters; no category filters), Today (the service the team published; the list opens on it on the service's day) and Prayer (the form, then My requests).
- `/nau-brah-ndu-ngoi/` (its own installable page, like `/scripture/` and `/nau-mpro/`; linked in the navbar as "Nau Brah Ndu Ngơi ↗"; the old `/bible/` only redirects here): Bunong Bible reader. Reads `bible_verses` and `bible_headings` (translation `bunong-vn`), saves each opened book in IndexedDB for offline reading. Highlights, saved verses and notes stay on the device, and are backed up to the person's account when they sign in from Settings (`src/bible/sync.ts`, `supabase/bible-notes.sql`; one row per account, private). `app/nau-brah-ndu-ngoi/index.html`, `public/nau-brah-ndu-ngoi/` (manifest and icons), `src/bible/`. Own styles in `src/bible/bible.css` (design approved from `bible-pwa/sample/index.html`).
- Old `pages/Lyrics.tsx` and `pages/Readings.tsx` still exist in code but are not linked in the navbar.

### Facebook sign-in and posting to a Page
- "Continue with Facebook" (Supabase Facebook provider) in the sign-in form and the Bible reader's sign-in. "Share to Facebook" on selected verses in Nau Brah Ndu Ngơi and on passage slides on the Scripture page posts straight to a Facebook Page the person manages (picked once, remembered); people with no Page get Facebook's share box with the verse copied. Page tokens stay on the server: `app/api/facebook.js` (logic in `api/_facebook-core.js`, tests in `lib/facebook.test.ts`), tables in `supabase/facebook-pages.sql` (no browser access). Client: `lib/facebook.ts`, `components/FacebookPost.tsx`. Setup steps for the Facebook app, Supabase and Vercel keys (`FB_APP_ID`, `FB_APP_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`): `docs/facebook-setup.md`. Graph API v26.0. Facebook allows no posting to personal profiles or Groups. Page posting is switched off for now (`FB_PAGE_POSTING = false` in `lib/facebook.ts`): sign-in asks only for public profile and email, and Share to Facebook opens Facebook's share box, until the church passes Meta business verification. Privacy and data deletion page: `app/public/privacy.html`.

### Posting recordings to a Facebook Page
- After Stop on the Live page, a church admin on the computer that runs the helper (`relay/`) gets Post to Facebook. The page hands the saved file to the helper once (`lib/recorder/posts.ts`, `components/RecordingPosts.tsx`); `relay/posts.mjs` prepares it (H.264 MP4, about 4 GB an hour at most), uploads it in pieces and survives a dropped connection or a restart. Each church connects its own Page with a key kept only on that computer (`facebook-pages.json`). Phones are not offered it. Any change to `relay/*.mjs` must also go into `app/public/downloads/ChurchLive-Windows-Setup.zip`. Tests: `node --test` in `relay/` (needs ffmpeg), `e2e/recorder-post.spec.ts`. The zip's starter is `relay/windows/kit/Start-Relay.bat`; keep the two the same. The zip has two video tools: `ffmpeg.exe` (2018, going live) and `ffmpeg-post.exe` (7.1 from the imageio-ffmpeg 0.6.0 wheel, posting), because the old one can't open some browser MP4s; keep the zip under GitHub's 100 MB. Setup: `relay/windows/Live-Stream-Setup-Guide.md`.

### Drafts of the Facebook post (local AI)
- With Ollama on the helper's computer, Post to Facebook opens a box (`components/PostBox.tsx`, `lib/recorder/postDraft.ts`) with a drafted title and invitation, and a list with times that the app makes itself. Nothing is posted before Post; typed words are never replaced unless Write another is pressed. `relay/writer.mjs` asks Ollama (this computer's models only, never while recording or live) and `relay/writer-rules.mjs` holds the prompt and refuses drafts with quotes, links, numbers or passages that were not given. Off in Settings, or an older helper: one tap posts as before.
- The facts come from the service item on screen (`lib/recorder/postFacts.ts`), for the list with times and the names it may use: a song gives its title, a verse its reference. Announcements, birthdays and prayers are left out. The Program for the day of the recording (also when another one is still picked) gives Today's Verse and the pastor; the verse's words go to the AI as background, and a draft that repeats five of them in a row is refused.
- The whole service goes along as background (`service` in the facts, up to 6,000 letters): every song, reading and the sermon title of each presentation shown during the recording, with the words on the slides, plus what the day's Program adds (names only). It is there to find what the service was about. A draft that repeats five words in a row, or names a song or reading that was not in the video, is refused; the third and last try goes without the background. No typed title: the sermon title comes from the Message item.
- Tests: `relay/*.test.mjs` (`server.test.mjs` needs `npm ci` in `relay/`), `lib/recorder/postFacts.test.ts`, `e2e/recorder-post-draft.spec.ts`.

### The Sunday agent (church computer, off by default)
- With the switch on in the Live page's Settings, the helper opens `/live/?ready=1` once on each chosen day (Sunday at first) from the set time (`relay/sunday.mjs`, rules in `sunday-rules.mjs`, kept in `sunday.json`). The page then starts the service from the program dated today (with none, the one open on this computer's Program page, with a warning), opens the screen window full screen on the projector and the Presenter on the main monitor, and lists its checks (`lib/sunday/`, `components/SundayPanel.tsx`). The person presses Record: no slate question, and the file goes to the chosen folder. "Get ready" does the same by hand. Phones never get it.
- It must never disturb a running service: slides are rebuilt only on the first slide and never while recording or live (`mayRebuild`); each window is opened when it is missing and has its own line in the list (the Presenter answers `hello`), because Chrome without the pop-up permission opens one window per click, a service on another computer is taken over only when the person says so, and a warning never blocks Record. The camera and microphone are never swapped for others.
- Start service is also beside the program picker on the Live page (`components/StartService.tsx`, computers only, signed in). It starts the picked program of any date, opens both windows or neither, turns into End service while the service runs (off while recording or live), offers Open windows when the screen window is closed (same slide), and asks before taking over a service on another computer. Tests: `e2e/recorder-start-service.spec.ts`.
- Start service on the Program page and the agent share `lib/startService.ts`; the projector's monitor is handled by `lib/projectorScreen.ts` (`#projector:fill`). Without Chrome's permissions, the first click on the projector fills it and does not move the slides.
- The checks also cover what the video says: the church name (a warning when it is missing or is not the church of the last recording on this computer), the slate (none chosen, another day's program, no verse or no pastor) and a title an earlier recording already has. Getting ready puts today's program on the slate by itself. The last recording is `last` in `sundayAgent`. Phones and computers that don't press Get ready see none of it.
- Ollama only words the checks (names and results, no people); a summary that leaves out an open check is dropped. The settings belong to the computer (`sundayAgent`, IndexedDB `sunday-agent`), so they are not in `KEYS`.
- Windows: `Install-Sunday.bat`, `Remove-Sunday.bat` and `sunday-setup.ps1` in `relay/windows/kit/` and in the zip (keep them the same). They start the helper at sign-in and set three Chrome policies for the app's address only.
- Tests: `lib/sunday/*.test.ts`, `lib/projectorScreen.test.ts`, `relay/sunday.test.mjs`, `e2e/recorder-sunday*.spec.ts` (with a pretend second monitor). Plan: `docs/plans/2026-12-29-sunday-agent.md`.

### Saving goes on behind the next recording
- At Stop, Chrome reads the whole file again for its safety check (about 6 seconds per GB on a fast computer, minutes for a service). A page can't skip it, so it runs in the background: `mr.onstop` in `pages/Recorder.tsx` reads everything about the recording at once, frees Record, and `finishFile` closes the file. Each file has its own row (`components/SaveRow.tsx`): saving, saved with Post to Facebook, or failed, each with its own draft. Anything new that belongs to one recording must be read in `onstop`, not after the file is closed.
- Until it is closed, the video is in `name.mp4.crswap` beside an empty file. It stays there after a crash; on a full drive Chrome deletes it.
- Nothing is posted or drafted while another recording runs, and a tap on Record in the 0.4 seconds after Stop does not count. Tests: `e2e/recorder-save-again.spec.ts`.

### What protects a service while it runs
- Leaving the Live page while recording, live or both asks first (`lib/recorder/liveGuard.ts`, `components/LeaveWarning.tsx`). Left any other way (Back), the recording is stopped and its file finished, and a message on the next page says saved or failed; the failed one stays until it is closed.
- A sound input that stops says so (`micLost` in `pages/Recorder.tsx`). The running recording can't take it back; it opens again by itself once nothing runs.
- The helper's `/posts` answer has the free space of the drive its files are on (`drive`), and `lib/recorder/drive.ts` warns. A browser never tells which drive a recording goes to, so the words name the drive.
- End service ends only the service this computer started: `endLiveRow` matches the church and `started_at`, so the start time in the browser and in the row must be the same.
- `lib/keepAwake.ts` keeps the computer awake while the screen window, the Presenter or the Sunday agent is on.
- Tests: `e2e/recorder-safety.spec.ts`. On GitHub, `.github/workflows/tests.yml` runs the type check, the unit tests and the helper's tests on every PR; the browser tests are still run by hand.

### Recording sound stays with the picture
- Chrome's MP4 (AAC) recorder keeps the time of the first piece of sound only and then counts samples, so a slow or fast sound card, or lost pieces, makes the sound slip further the longer the recording is, with no trace in the file. `lib/recorder/steadySound.ts` (in a worker) matches the samples to real time before the recorder gets them: silence for missing sound, and tiny stretches for drift. Every piece given out has the same length (another length restarts Chrome's encoder), and recording starts only once its sound is flowing. Browsers without the tools for it record as before. Tests: `lib/recorder/steadySound.test.ts`, `e2e/recorder-steady-sound.spec.ts`. The Linux test browser has no AAC and keeps the times (Opus), so a normal test recording does not show the slip: measure with the file's times ignored.

### Database (Supabase)
- `lyric_songs`, `readings`, `reading_categories`, `scripture_studies`, `presentations`, `saved_people`.
- Migrations live in `supabase/*.sql`. Each one is run by the user, never by Claude.
- Public read on songs, readings and saved people. Writes are limited to the signed-in owner.

### Only me
- Presentations and Scripture studies can be private to the person who made them (`private` column, `supabase/plans-only-me.sql`): A Team | Only me switch (`components/VisSwitch.tsx`) sits under each title on the Presentations page and beside the open study on the Scripture page; private presentations get an orange edge (colour tokens `--private*`). Only the maker can make something private. Programs are always the team's.

### Church owner
- Each church has an owner (`churches.owner_id`, the person who started it; `supabase/church-owner.sql`). The database stops anyone else removing the owner or changing their role, keeps the owner an admin, and lets only the owner hand the church over, in two steps (`supabase/church-owner-offer.sql`): the owner offers it to an admin (`offer_ownership`, cancellable), who accepts or declines (`respond_ownership`) from the Team page or the bell. The one-step `transfer_ownership` is switched off. Admins may change only the church's name directly.

### The remote without internet (the church's own network)
- The phone remote and the presenter on another computer work on the church's Wi-Fi with no internet, beside the internet way. The helper on the church computer serves one page over plain http on port 8788 and passes messages (`relay/remote.mjs`, rules in `remote-rules.mjs`; a program of its own, started by `server.mjs` only where `Install-Remote.bat` left the file `remote-on`). It must never reach stream keys, recordings or posting. Plain http is on purpose: an https page can't talk to a computer without a certificate.
- The page is `app/local/index.html` with `src/local/`, built into one file by `vite.local.config.ts` (`npm run build:local`, part of `build`; `public/local/` is not committed). The screen window hands it to the helper when it differs, so the two always match. Nothing in it may load from elsewhere. It has no service worker, no wake lock and no clipboard (http), so `nosleep.js` keeps the phone awake.
- `lib/remoteLan.ts` is the connection (it tries the computer's other addresses and comes back by itself); `remoteLan` in browser storage is this computer's, so it is not in `KEYS`. Chrome asks before the app may talk to the helper, so the first time takes a press on Connect; the projector never asks by itself.
- Taps (`lib/useRemoteLink.ts`, `lib/remote.ts`): one at a time, in order, by every open way, with the same number. The screen uses a number once (`TapBook`) and refuses one older than 3 seconds, and says so; a failed tap drops the ones waiting behind it. News older than what the phone has is left out (`isOldNews`).
- Tests: `relay/remote.test.mjs`, `lib/remote.test.ts`, `e2e/local-remote.spec.ts` (the real helper, 500 taps with messages lost, doubled and late). Windows files: `Install-Remote.bat`, `Remove-Remote.bat`, `remote-setup.ps1` in `relay/windows/kit/` and in the zip (keep them the same).

### Add a song during the service
- "Add a song" on the phone remote, the Presenter and the Presenter on another computer puts a hymn-book song or one of the church's own into the running service, behind the item on the screen. The slide on the screen never moves. Show now and Undo stay until the song has been on the screen. Only the slides change: the program, the brochure and Nau Mpro are not touched, and a new Start service makes the slides without it. Only decks made from a program get it (`service` on the deck).
- The screen window does the work (`changeRef` in `pages/Projector.tsx`): it finds the song (`lib/serviceSongs.ts`, with a copy in IndexedDB for no internet), inserts it (`lib/addSong.ts`) and tells the others. Its channels stay open when the slides change, so they read the slides from `here`, never from `deck` in a dependency list. The Presenter on the same computer gets the new slides in the `slides` message, because localStorage can lag behind in another window. The helper passes the messages on unread, so it needs no change.
- A jump carries the name of the slides it was made for, and the screen refuses one made on an old list. While someone types or picks a song, only Page Up and Page Down move the slides (`isTyping` in `lib/slideInput.ts`). The Sunday agent never rebuilds slides that have an added song.
- Tests: `lib/addSong.test.ts`, `e2e/add-song.spec.ts`, `e2e/local-remote.spec.ts`.

### Notifications
- The bell in the navbar (`components/NotificationBell.tsx`, `lib/notifications.ts`) lists the signed-in person's notifications. The database writes them (`supabase/notifications.sql` triggers): join requests to the church's admins, added / role changed / removed to that person, new churches to site admins; and for service plans (`supabase/notifications-plans.sql`): a program made or published for an upcoming Sunday, a published program changed afterwards (admins, once per publish), a song or reading used in an upcoming program edited or deleted. Never every edit. Admins accept or decline join requests from the list. A welcome banner under the navbar shows once after someone is added.

### English / Vietnamese (Nau Mpro and the Bible reader)
- The app words (buttons, tabs, menus, messages) of the Nau Mpro App and Nau Brah Ndu Ngơi are in English or Vietnamese: `lib/i18n.ts` (`useLang`, `t("English text")`, `rich` for **bold** parts) and `lib/vi.ts` (the Vietnamese, keyed by the English text, plus Vietnamese Bible book names). The phone's language picks the first choice; it is kept on the phone (`appLang`). Switch: the EN/VI button in Nau Mpro's top bar, and Settings > Language in the Bible reader. Songs and Bible text are not translated. Add every new word in those apps to `lib/vi.ts`. The team app stays English.

### Form suggestions (no AI, only counting)
- Song language and category, reading category, sermon series and who leads an item are suggested from what the church usually picks. `lib/adaptive/` (`rules.ts` has the limits and the off switch `ADAPTIVE_ON`), `components/AdaptiveHint.tsx`, `supabase/adaptive.sql`. A sure value fills an empty field on a new song or reading, with Undo; a less sure one is a button; otherwise nothing. Outcomes are recorded after the save, never awaited, and every error is swallowed. Who leads is learned on the first Publish of a date. The half-lives are in both `rules.ts` and the SQL: change both.

### Browser storage and accounts
- Work the app keeps in the browser (slideshow list, recent items, drafts, favourites, notes, projector deck) belongs to one account. `lib/accountData.ts` sets it aside when a different account (or nobody) signs in on the same browser and brings it back on that account's next sign-in. Add any new browser key that holds account work to its `KEYS` list.
- The Program page only turns its browser draft into a program for the account and church that made it (`programDraftOwner`).

### Key files
- `app/src/components/NavBar.tsx`: navbar links and the Light/Dark button.
- `app/src/index.css`: all styles, including the colour tokens at the top.
- `app/src/lib/programPdf.ts`: builds the two-page program PDF.
- `app/src/lib/slides.ts`, `lib/richtext.ts`: slide layout and formatting.
- `app/public/fonts/`: fonts used by the PDF.

### Open items
- Saved people table: the SQL file exists, and the user has run it.
- Program PDF: the Order of Worship layout is being refined. Check the latest PDF before changing it again.
- The original `churchApp/index.html` thumbnail page has been ported to `#thumbnail`.
